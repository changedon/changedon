// Opens one pull request per marked fact that changed. What the marks call for is read by client/src/check, the core shared with "changedon check".
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { signed } from './attribution.mjs';
import { automerge, memoryOf, OTHER_COMMITS, readingsOf, STATE_PAUSE_MS, STATE_TRIES, withSection } from './automerge.mjs';
import { doubtOf } from './confirm.mjs';
import { proofOf } from './steps.mjs';
import { safeGit } from '../client/src/check/files.mjs';
import { code, WRITTEN_MAX, told } from '../client/src/check/finding.mjs';
import { edited } from '../client/src/check/marked.mjs';
import { findingsOf } from '../client/src/check/repository.mjs';
import { branchOf, homeOf, LABEL, messageOf, OWN_MESSAGE, PREFIX } from '../client/src/check/telling.mjs';

const WORKFLOWS = /^\.github\/workflows\//;
const PERMISSIONS = 'the job needs "permissions: contents: write" and "pull-requests: write"';
const SETTING = 'Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests"';

const waits = (from) => `Announced, not in force yet: this stays a draft until ${from}. Do not merge it before that day.`;
const dayMark = (from) => `<!-- from ${from} -->`;

/** A new issue at ChangedOn that names the public reference and the value told, never the repository. */
const reportOf = (change) => `https://github.com/changedon/changedon/issues/new?title=${encodeURIComponent(`Wrong value: ${change.fact}, ${change.new}`)}`;

/** The pull request of one change; an announced one says that it waits, and the day stays readable for the next run. */
export function pullOf(change, today, { attribution } = {}) {
	return signed(told(change, today, { after: [...proofOf(change), '', `Is this value wrong? [Report it](${reportOf(change)}).`, ...(change.announced ? ['', waits(change.from)] : []), ...(change.from ? ['', dayMark(change.from)] : [])] }), { attribution });
}

const gitIn = (root) => (...args) => execFileSync('git', [...safeGit(root), ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

/** The tree entries of a change; throws when the file on disk is not the one committed. */
function entriesOf(change, files, git) {
	return [...new Set(change.places.map((p) => p.path))].map((path) => {
		const { text } = files.find((f) => f.path === path);
		if (git('cat-file', 'blob', `HEAD:${path}`) !== text || text.includes('\uFFFD')) throw new Error(`${path} on disk is not the committed file, or is not UTF-8`);
		return { path, mode: git('ls-files', '-s', '--', path).slice(0, 6), type: 'blob', content: edited(text, change.places.filter((p) => p.path === path).map((p) => p.edit)) };
	});
}

const PAUSE_MS = 1000;

/** GitHub asks for a second between two writes. */
function githubFor(inputs, send, userAgent, wait) {
	let hasWritten = false;
	const headers = { accept: 'application/vnd.github+json', authorization: `Bearer ${inputs.token}`, 'user-agent': userAgent, 'content-type': 'application/json' };
	return async (path, body, method = body ? 'POST' : 'GET') => {
		if (method !== 'GET' && path !== '/graphql') {
			if (hasWritten) await wait(PAUSE_MS);
			hasWritten = true;
		}
		const response = await send(path === '/graphql' ? inputs.github.replace(/\/api\/v3$|$/, (end) => (end ? '/api/graphql' : '/graphql')) : `${inputs.github}/repos/${inputs.repository}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
		const answer = response.status === 204 ? {} : await response.json().catch(() => ({}));
		if (response.ok && !answer.errors) return answer;
		const said = answer.message ?? answer.errors?.[0]?.message ?? '';
		throw Object.assign(new Error(`GitHub answered ${response.status} on ${path.split('?')[0]}: ${said}`), { status: response.status });
	};
}

async function close(pull, why, github) {
	await github(`/issues/${pull.number}/comments`, { body: why });
	await github(`/pulls/${pull.number}`, { state: 'closed' }, 'PATCH');
}

const commitMark = (sha) => `<!-- commit ${sha} -->`;
/** The commits the action wrote, as the text of the pull request keeps them. */
const writtenIn = ({ body }) => [memoryOf(body)?.commit, /<!-- commit (\w+) -->/.exec(body ?? '')?.[1]].filter(Boolean);
/** Whether the last commit of a pull request is the one the action wrote: by its name when the text keeps it, else by its message. */
const isOwn = (pull, sha, isOurs) => (writtenIn(pull).length ? writtenIn(pull).includes(sha) : isOurs);
/** A draft the action opened to wait for a day; any other draft was made by someone, to stop it. */
const WAITING = /^Announced, not in force yet: .*$/m;
const isWaiting = (pull) => pull.draft && WAITING.test(pull.body ?? '');

/** Closes the open pull requests of a reference that no longer tell its value. */
async function closeOutdated(home, wanted, branches, { github, owner }) {
	const closed = [];
	const aside = [];
	for (const branch of branches.filter((b) => b.startsWith(home) && !b.slice(home.length).includes('/') && b !== wanted)) {
		for (const pull of await github(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`)) {
			const last = await github(`/git/ref/heads/${branch}`);
			const { message } = await github(`/git/commits/${last.object.sha}`);
			if (!isOwn(pull, last.object.sha, OWN_MESSAGE.test(message))) {
				aside.push({ path: 'pull request', line: pull.number, reason: 'it holds other commits and a value that is no longer the one to write: close it by hand' });
				continue;
			}
			await close(pull, 'Closed: this is no longer the value to write here.', github);
			await github(`/git/refs/heads/${branch}`, null, 'DELETE');
			closed.push(`closed: #${pull.number} ${pull.title}`);
		}
	}
	return { closed, aside };
}

const READY = 'mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } } }';

const SAME_CHANGE_DAYS = 31;

/** Whether a closed pull request already told this change: a value that comes back months later is a new one. */
function isSameChange(pull, { from }) {
	const told = toldDay(pull);
	return !told || !from || Math.abs(Date.parse(from) - Date.parse(told)) <= SAME_CHANGE_DAYS * 86_400_000;
}

const toldDay = (pull) => /<!-- from (\d{4}-\d{2}-\d{2}) -->/.exec(pull.body ?? '')?.[1];
const timesIn = (text, part) => text.split(part).length - 1;

/** Whether a pull request conflicts; GitHub works it out after the first question, so it is asked again. */
async function isConflicting(number, { github, wait }) {
	for (let tries = 1; ; tries += 1) {
		const { mergeable_state: state } = await github(`/pulls/${number}`);
		if (state !== 'unknown' || tries === STATE_TRIES) return state === 'dirty';
		await wait(STATE_PAUSE_MS);
	}
}

/** What an open pull request lacks, or null; automerge finds a conflict by itself and keeps the days read. */
async function staleOf(pull, change, context) {
	const { inputs, base } = context;
	if (pull.base.ref !== base) return null;
	const shown = change.places.slice(0, WRITTEN_MAX);
	const missing = shown.find(({ path }) => timesIn(pull.body ?? '', `| ${code(`${path}:`).slice(0, -1)}`) < shown.filter((p) => p.path === path).length);
	if (missing) return `is open without every mark of ${missing.path}`;
	return !inputs.automerge && (await isConflicting(pull.number, context)) ? `conflicts with ${base}` : null;
}

const TABLE = /\| Where \| Old \| New \|\r?\n(?:\|.*\r?\n)+/;

/** Writes an open pull request again when it lacks a mark or conflicts, unless someone added a commit to it. */
async function refresh(pull, change, context) {
	const { github, branch, today } = context;
	const stale = await staleOf(pull, change, context);
	if (!stale) return {};
	const lastOf = async () => (await github(`/git/ref/heads/${branch}`)).object.sha;
	const other = { aside: `#${pull.number} ${stale} and holds other commits: write it there by hand` };
	const own = await lastOf();
	if (!isOwn(pull, own, false)) return other;
	if (!TABLE.test(pull.body)) return { aside: `#${pull.number} ${stale} and its table was taken out: write it there by hand` };
	const commit = await commitOf(change, context);
	// Writing the commit takes seconds: someone may have pushed meanwhile.
	if ((await lastOf()) !== own) return other;
	await github(`/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, 'PATCH');
	pull.body = pull.body.replace(TABLE, () => TABLE.exec(pullOf(change, today).body)[0]).replaceAll(`commit ${own} -->`, `commit ${commit.sha} -->`);
	await github(`/pulls/${pull.number}`, { body: pull.body }, 'PATCH');
	return { said: `written again: #${pull.number} ${pull.title}, it ${stale.replace('is open', 'was open').replace('conflicts', 'conflicted')}`, commit: commit.sha };
}

/** Keeps an open pull request in line with the marks; its draft ends on the day. */
async function followOpen(pull, change, context) {
	const { github } = context;
	const done = await refresh(pull, change, context);
	if (!isWaiting(pull) || change.announced) return done;
	await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const title = pull.title.replace(', in force from ', ', since ');
	await github(`/pulls/${pull.number}`, { title, body: (pull.body ?? '').replace(WAITING, 'Announced, and now in force.') }, 'PATCH');
	return { ...done, said: `ready: #${pull.number} ${title}` };
}

/** Whether an open pull request tells another day than the publisher does now. */
const hasMoved = (pull, { from }) => Boolean(from && toldDay(pull) && toldDay(pull) !== from);

async function commitOf(change, { github, head, files, git }) {
	const tree = await github('/git/trees', { base_tree: head.tree, tree: entriesOf(change, files, git) });
	return github('/git/commits', { message: messageOf(change), tree: tree.sha, parents: [head.sha] });
}

/** The publisher moved the day: the pull request follows, unless someone added a commit to it. */
async function moveOpen(pull, change, { github, branch, head, files, git, today, inputs }) {
	const last = await github(`/git/ref/heads/${branch}`);
	const { message } = await github(`/git/commits/${last.object.sha}`);
	if (!isOwn(pull, last.object.sha, message === messageOf(change))) return { aside: `#${pull.number} holds other commits and tells another day: the publisher now gives ${change.from}` };
	const commit = await commitOf(change, { github, head, files, git });
	await github(`/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, 'PATCH');
	if (isWaiting(pull) && !change.announced) await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const { title, body } = pullOf(change, today, inputs);
	await github(`/pulls/${pull.number}`, { title, body: `${body}\n${commitMark(commit.sha)}` }, 'PATCH');
	return { said: `moved to ${change.from}: #${pull.number} ${title}`, number: pull.number, commit: commit.sha };
}

/** Opens the pull request of a change, once; on the day an announced value takes effect, takes its draft out of draft. */
async function propose(change, context) {
	const { github, branches, owner, base, head, files, git, today, inputs } = context;
	const branch = branchOf(change);
	const pull = pullOf(change, today, inputs);
	const known = (await github(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}`)).sort((a, b) => b.number - a.number);
	const open = known.find((p) => p.state === 'open');
	const undone = known.find((p) => p.merged_at && isSameChange(p, change))?.number;
	if (open) return { number: open.number, undone, ...(await (hasMoved(open, change) ? moveOpen(open, change, { github, branch, head, files, git, today, inputs }) : followOpen(open, change, { ...context, branch }))) };
	const settled = known.find((p) => !p.merged_at && isSameChange(p, change));
	if (settled) return { aside: `#${settled.number} was closed: the same change is not proposed again` };
	if (branches.includes(branch)) await github(`/git/refs/heads/${branch}`, null, 'DELETE');
	const commit = await commitOf(change, { github, head, files, git });
	await github('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
	try {
		const opened = await github('/pulls', { ...pull, body: `${pull.body}\n${commitMark(commit.sha)}`, head: branch, base, draft: change.announced });
		// A label is a way to find it: without the right to set one, the pull request stands.
		await github(`/issues/${opened.number}/labels`, { labels: [LABEL] }).catch(() => {});
		return { said: `opened: #${opened.number} ${pull.title}`, number: opened.number, undone, commit: commit.sha };
	} catch (error) {
		await github(`/git/refs/heads/${branch}`, null, 'DELETE');
		if (change.announced && error.status === 422) return { aside: `${change.new} is announced for ${change.from}; no draft pull request in this repository, it will be proposed that day` };
		throw error;
	}
}

const blobOf = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');

/** Whether a pull request holds what the action would write today, file by file, and nothing else. */
async function holdsToday(pull, change, { github, files, git }) {
	const wanted = new Map(entriesOf(change, files, git).map(({ path, content }) => [path, blobOf(content)]));
	if (pull.changed_files !== wanted.size) return false;
	for (let page = 1; (page - 1) * 100 < wanted.size; page += 1) {
		const held = await github(`/pulls/${pull.number}/files?per_page=100&page=${page}`);
		if (held.some((file) => wanted.get(file.filename) !== file.sha)) return false;
	}
	return true;
}

/** The pull request as it must be to merge: written again when the default branch or the marks moved, null when someone else worked on it. */
async function upToDate(pull, change, written, context) {
	if (written) return { pull, commit: written };
	const { github } = context;
	const commit = pull.head.sha;
	const memory = memoryOf(pull.body);
	const isCurrent = await holdsToday(pull, change, context);
	if (memory ? memory.commit !== commit : !isCurrent) return null;
	if (isCurrent && pull.mergeable_state !== 'behind') return { pull, commit };
	const next = await commitOf(change, context);
	await github(`/git/refs/heads/${branchOf(change)}`, { sha: next.sha, force: true }, 'PATCH');
	return { pull, commit: next.sha };
}

/** Merges the pull request of a change when nothing stands in the way, or tells what does. */
async function mergeOrTell({ number, undone, commit: written }, change, context) {
	const pull = await context.github(`/pulls/${number}`);
	const origin = await context.reader.origin(change.source);
	const memory = memoryOf(pull.body);
	const current = await upToDate(pull, change, written, context);
	if (!current) {
		if (memory) await context.github(`/pulls/${number}`, { body: withSection(pull.body, `Not merged by itself: ${OTHER_COMMITS}.`, memory) }, 'PATCH');
		return { aside: `#${number} is not merged by itself: ${OTHER_COMMITS}` };
	}
	const readings = readingsOf(written ? null : memory, origin, change.announced);
	const done = await automerge(current.pull, change, { ...readings, commit: current.commit }, { ...context, origin, undone });
	if (done.isMerged) await context.github(`/git/refs/heads/${branchOf(change)}`, null, 'DELETE').catch(() => {});
	return done;
}

const CHECKS = 'the job needs "permissions: checks: read" and "statuses: read" to see the checks';
const explained = (error) => (/not accessible/.test(error.message) && error.message.includes('/graphql') ? `${error.message}: ${CHECKS}` : error.status === 403 || error.status === 404 ? `${error.message.replace(/\.$/, '')}. For a pull request ${PERMISSIONS}, and the repository, and its organization if any, must allow it: ${SETTING}` : error.message);

/** Whether a job that did not ask for pull requests lacks the right to open one: the correction is then shown, and the job does not fail. */
const isUnasked = (error, inputs) => !inputs.pullAsked && error.status === 403 && /not accessible by|not permitted to create/i.test(error.message);

/** Brings the pull requests in line with the changes; returns what was done and what could not be. */
async function tellChanges({ changes, read }, context) {
	const { github, git, inputs } = context;
	const said = [];
	const aside = [];
	const errors = [];
	let withheld = 0;
	const refuse = (change, reason) => aside.push({ fact: change.fact, path: change.places[0].path, line: change.places[0].line, reason });
	const { default_branch: base } = await github('');
	const head = { sha: git('rev-parse', 'HEAD').trim(), tree: git('rev-parse', 'HEAD^{tree}').trim() };
	const last = await github(`/git/ref/heads/${base}`);
	if (last.object.sha !== head.sha) {
		for (const change of changes) refuse(change, `not proposed: this run is not on the last commit of ${base}`);
		return { told: said, aside, errors, withheld };
	}
	const branches = (await github(`/git/matching-refs/heads/${PREFIX}?per_page=100`)).map((ref) => ref.ref.replace('refs/heads/', ''));
	const owner = inputs.repository.split('/')[0];
	for (const reference of read) {
		const change = changes.find((c) => c.fact === reference);
		try {
			if (change?.places.some((p) => WORKFLOWS.test(p.path))) {
				refuse(change, `${change.new} is to be written by hand: the token of a workflow cannot change a workflow file`);
				continue;
			}
			const outdated = await closeOutdated(homeOf(reference), change ? branchOf(change) : null, branches, { github, owner });
			said.push(...outdated.closed);
			aside.push(...outdated.aside.map((a) => ({ fact: reference, ...a })));
			if (!change) continue;
			const doubt = await doubtOf(change, context);
			if (doubt) {
				refuse(change, doubt);
				continue;
			}
			const done = await propose(change, { ...context, branches, owner, base, head });
			if (done.said) said.push(done.said);
			if (done.aside) refuse(change, done.aside);
			if (!inputs.automerge || !done.number || done.aside) continue;
			const merged = await mergeOrTell(done, change, { ...context, base, head });
			if (merged.said) said.push(merged.said);
			if (merged.aside) refuse(change, merged.aside);
		} catch (error) {
			if (isUnasked(error, inputs)) withheld += change ? 1 : 0;
			else errors.push(`${reference}: ${explained(error)}`);
		}
	}
	return { told: said, aside, errors, withheld };
}

/** Tells the marked facts that were read; returns the findings, what was done and what could not be. */
export async function tellMarked(found, files, root, inputs, { fetch: send, now, userAgent, wait }) {
	const today = now.toISOString().slice(0, 10);
	const done = inputs.pull && found.read.length ? await tellMarks(found, { files, git: gitIn(root), github: githubFor(inputs, send, userAgent, wait), fetch: send, userAgent, inputs, now, today, reader: found.reader, wait }) : { told: [], aside: [], errors: [], withheld: inputs.pullAsked ? 0 : found.changes.length };
	const findings = findingsOf(found.changes);
	return { findings, aside: [...found.aside, ...done.aside], right: found.right, withheld: done.withheld, told: done.told, errors: done.errors };
}

/** With nothing to change, a token that cannot read the pull requests is no failure: there is nothing to tell. */
async function tellMarks(found, context) {
	try {
		return await tellChanges(found, context);
	} catch (error) {
		const isShown = isUnasked(error, context.inputs);
		return { told: [], aside: [], errors: found.changes.length && !isShown ? [explained(error)] : [], withheld: isShown ? found.changes.length : 0 };
	}
}
