// Compares the values marked "changedon: <reference>" with the ones in force, and opens one pull request per reference that changed.
// Whatever is not certain is left as it is, and told in the summary.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { automerge, memoryOf, OTHER_COMMITS, readingsOf } from './automerge.mjs';
import { code, WRITTEN_MAX, PULL, told } from './finding.mjs';
import { changesOfLists, isListMark } from './lists.mjs';
import { extensionOf, isMap, mappedBy, marksIn, marksOfMap } from './marks.mjs';
import { officialReader, readReference } from './official.mjs';
import { editOf, judgeDate, judgeNumber, namesOther, numbersIn } from './values.mjs';

const PREFIX = 'changedon/';
const WORKFLOWS = /^\.github\/workflows\//;
const BINARY = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'woff', 'woff2', 'ttf', 'zip', 'gz', 'parquet', 'csv', 'lock', 'svg']);
const PERMISSIONS = 'the job needs "permissions: contents: write" and "pull-requests: write"';
const SETTING = 'Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests"';

/** The files that may hold a mark. */
export const mayHoldMarks = (path) => !BINARY.has(extensionOf(path));

/** Every mark of the repository, with the text of the file it points into. */
export function marksOf(files) {
	const byPath = new Map(files.map((f) => [f.path, f.text]));
	return files.flatMap(({ path, text }) => {
		if (!isMap(path)) return marksIn(path, text).map((mark) => ({ ...mark, path, text }));
		const target = mappedBy(path);
		if (!byPath.has(target)) return [{ reference: '', line: 1, path, text, reason: `${target} is not in the repository` }];
		return marksOfMap(text, byPath.get(target)).map((mark) => ({ ...mark, path: target, text: byPath.get(target) }));
	});
}

const shifted = (judged, piece) => (judged.edit ? { ...judged, edit: { ...judged.edit, start: judged.edit.start + piece.start, end: judged.edit.end + piece.start } } : judged);

/** The marked line with its comments left blank, so that an offset stays an offset. */
function lineOf({ text, pieces }) {
	const from = text.lastIndexOf('\n', pieces[0].start - 1) + 1;
	const close = text.indexOf('\n', pieces.at(-1).end);
	const to = close < 0 ? text.length : close;
	let line = '';
	for (const { start, end, literal, code } of pieces) {
		const quoted = code && !literal;
		line = `${line.padEnd(start - from - (quoted ? 1 : 0))}${quoted ? text[start - 1] : ''}${text.slice(start, end)}${quoted ? text.slice(end, end + 1) : ''}`;
	}
	return { from, line: line.padEnd(to - from) };
}

const VALUE_AFTER = /(?:^|(?<![=!<>+\-*/%&|^?])=|=>|:|=\{|\breturn)\s*$/;
const VALUE_BEFORE = /^\s*(?:$|[,;}]|as const\b|\/?>\s*$)/;
const NUMBER_CALL = /(?:\bnew\s+)?(?:\b\w+\.)?\b(?:Decimal|Number|Big|BigNumber|parseFloat|float)\(\s*$/;
const TERNARY = /\?(?![?.:])/;
/** Names whose number says how to show, place or repeat something. */
const SETTING_NAME = /(?:digits?|decimals?|precision|scale|places|round|dp|indent|width|height|size|cols?|rows?|columns?|span|index|count|length|version|step|page|order|priority|level|weight|limit|delay|timeout|retries|hours?|heures?|days?|jours?)$/i;
const VALUE_NAME = /(?:value|valeur|rate|taux|amount|montant|price|prix|wage|salary|salaire)$/i;
const NAME = /([\p{L}\p{N}_$-]+)["'`]?\s*(?:[:=]|=\{|=>)\s*$/u;

/** Whether the name given to the number may be the one of the reference; next to other properties, it must be. */
function isNamedForValue(before, after, reference) {
	const name = NAME.exec(before)?.[1] ?? '';
	if (SETTING_NAME.test(name)) return false;
	const hasOthers = /[,:]|=\{|=["']/.test(`${before.replace(NAME, '')}${after.replace(/^\s*[,;}\s]*$/, '')}`);
	const words = reference.split('-').filter((word) => word.length > 2);
	return !hasOthers || VALUE_NAME.test(name) || words.some((word) => name.toLowerCase().includes(word));
}

/** In a program, whether a number, or the string that holds it, is the whole value given to something. */
function isWholeValue({ from, line }, piece, number, reference) {
	const [start, end] = piece.literal ? [number.start, number.end] : [piece.start - 1, piece.end + 1];
	const lead = line.slice(0, start - from).replace(/(?:""|''|\b[rbfu]{1,2})$/i, '');
	const after = line.slice(end - from).replace(/^(?:""|'')/, '');
	const isCall = NUMBER_CALL.test(lead);
	const before = lead.replace(NUMBER_CALL, '').replace(/([\w$]+)\s*:\s*[\w.]+\s*=\s*$/, '$1 = ');
	const isInCall = before.split('(').length > before.split(')').length;
	if (isInCall || TERNARY.test(before) || !VALUE_AFTER.test(before) || !isNamedForValue(before, after, reference)) return false;
	return isCall ? /^\s*\)\s*(?:$|[,;}])/.test(after) : VALUE_BEFORE.test(after);
}

function numberOf(mark) {
	const { text, pieces } = mark;
	if (!pieces.length) return { numbers: [], unread: false };
	const line = lineOf(mark);
	const read = pieces.map((piece) => ({ piece, ...numbersIn(text.slice(piece.start, piece.end), piece) }));
	const numbers = read.flatMap(({ piece, numbers: found }) =>
		found.map((n) => {
			const number = { ...n, start: n.start + piece.start, end: n.end + piece.start };
			return { ...number, misplaced: Boolean(piece.code) && !isWholeValue(line, piece, number, mark.asked.code) };
		})
	);
	return { numbers, unread: read.some((r) => r.unread) };
}

function dateOf(mark, day) {
	if (!mark.pieces.length) return { reason: 'no date found on the marked line' };
	const start = mark.pieces[0].start;
	let text = '';
	for (const piece of mark.pieces) text = text.padEnd(piece.start - start) + mark.text.slice(piece.start, piece.end);
	return shifted(judgeDate(text, day), { start });
}

/** What one mark calls for today: { same }, { ahead }, { edit }, { reason }; `later` is the edit of the value announced. */
function judge(mark, official) {
	const { asked } = mark;
	if (asked.source) return dateOf(mark, official.day);
	if (asked.since) {
		if (official.sinceIsMinimum) return { reason: 'the publisher does not date the value in force' };
		const judged = dateOf(mark, official.since);
		if (official.next && judged.written === official.next.from) return { ahead: true };
		return { ...judged, later: official.next && judged.same ? dateOf(mark, official.next.from).edit : undefined };
	}
	if (mark.pieces.length && namesOther(`${lineOf(mark).line.replace(/&[#\w]+;|\\u[0-9a-f]{4}/gi, ' ')} ${mark.name ?? ''}`, official.unit)) return { reason: `the line names another unit than the one of the reference (${official.unit})` };
	const judged = judgeNumber(numberOf(mark), official);
	if (!judged.same || !official.next) return judged;
	const next = editOf(judged.form, judged.start, judged.end, official.next.value);
	return { same: true, later: next.edit, laterReason: next.reason };
}

const placeOf = ({ mark, edit }) => ({ path: mark.path, line: mark.line, old: mark.text.slice(edit.start, edit.end), new: edit.text, isSince: Boolean(mark.asked.since), edit });

const oldOf = (places) => [...new Set(places.filter((p) => !p.isSince).map((p) => p.old))].join(', ');

/** The finding of one reference, from what its marks call for; null when every place is right. */
function changeOf(reference, official, judged) {
	const values = judged.filter((j) => !j.mark.asked.since);
	const outdated = judged.filter((j) => j.edit);
	const finding = (value, from, announced, places) => ({ fact: reference, name: official.name, publisher: official.publisher, ends: false, old: oldOf(places), new: value, from, announced, days: null, page: official.page, proof: official.proof, gesture: PULL, source: official.source, places });
	if (outdated.length) return finding(official.day ?? official.value, official.day || official.sinceIsMinimum ? null : official.since, false, outdated.map(placeOf));
	const isSettled = values.length > 0 && judged.every((j) => j.same);
	if (!official.next || !isSettled || values.some((j) => !j.later)) return null;
	return finding(official.next.value, official.next.from, true, judged.filter((j) => j.later).map((j) => placeOf({ mark: j.mark, edit: j.later })));
}

/** What the marks call for: the changes, and the places left as they are with the reason. */
export async function changesOfMarks(marks, reader) {
	const aside = [];
	const leave = (mark, reason) => aside.push({ fact: mark.reference, path: mark.path, line: mark.line, reason });
	const groups = new Map();
	for (const mark of marks) {
		const asked = mark.reason ? null : readReference(mark.reference);
		if (!asked) leave(mark, mark.reason ?? 'not a reference');
		else {
			const key = asked.code ?? mark.reference;
			groups.set(key, [...(groups.get(key) ?? []), { ...mark, asked }]);
		}
	}
	const changes = [];
	const read = [];
	let right = 0;
	for (const [reference, group] of groups) {
		const { code, source, id } = group[0].asked;
		const official = await (code ? reader.value(code) : reader.day(source, id));
		if (official.reason) {
			for (const mark of group) leave(mark, official.reason);
			continue;
		}
		read.push(reference);
		let judged = group.map((mark) => ({ mark, ...judge(mark, official) }));
		for (const j of judged) {
			if (j.reason) leave(j.mark, j.reason);
			if (j.ahead) leave(j.mark, `already holds the value announced for ${official.next.from}`);
			if (j.laterReason) leave(j.mark, `${official.next.value} is announced for ${official.next.from}: ${j.laterReason}`);
		}
		// A date of effect never moves without its value.
		if (judged.some((j) => !j.mark.asked.since && (j.reason || j.ahead))) judged = judged.filter((j) => !j.mark.asked.since);
		right += judged.filter((j) => j.same).length;
		const change = changeOf(reference, official, judged);
		if (change) changes.push(change);
	}
	return { changes, aside, read, right };
}

const slug = (text) => text.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[.-]+|[.-]+$|\.lock$/g, '');
/** A readable name for a branch; what it loses comes back as a short digest, so that two references never share one. */
function homeOf(reference) {
	const name = reference.split('/').map(slug).filter(Boolean).join('/');
	return `${PREFIX}${name === reference ? name : `${name}-${createHash('sha256').update(reference).digest('hex').slice(0, 8)}`}/`;
}
/** One branch per reference and value; a list has the digest of its version for a value. */
export const branchOf = ({ fact, new: value, version }) => `${homeOf(fact)}${version ?? value}`;

const waits = (from) => `Announced, not in force yet: this stays a draft until ${from}. Do not merge it before that day.`;
const dayMark = (from) => `<!-- from ${from} -->`;

/** The pull request of one change; an announced one says that it waits, and the day stays readable for the next run. */
export function pullOf(change, today) {
	return told(change, today, { after: [...(change.announced ? ['', waits(change.from)] : []), ...(change.from ? ['', dayMark(change.from)] : [])] });
}

/** The text with every edit written. */
export function edited(text, edits) {
	return [...edits].sort((a, b) => b.start - a.start).reduce((out, { start, end, text: written }) => out.slice(0, start) + written + out.slice(end), text);
}

const gitIn = (root) => (...args) => execFileSync('git', ['-c', `safe.directory=${root}`, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

/** The tree entries of a change; throws when the file on disk is not the one committed. */
function entriesOf(change, files, git) {
	return [...new Set(change.places.map((p) => p.path))].map((path) => {
		const { text } = files.find((f) => f.path === path);
		if (git('cat-file', 'blob', `HEAD:${path}`) !== text || text.includes('\uFFFD')) throw new Error(`${path} on disk is not the committed file, or is not UTF-8`);
		return { path, mode: git('ls-files', '-s', '--', path).slice(0, 6), type: 'blob', content: edited(text, change.places.filter((p) => p.path === path).map((p) => p.edit)) };
	});
}

function githubFor(inputs, send, userAgent) {
	const headers = { accept: 'application/vnd.github+json', authorization: `Bearer ${inputs.token}`, 'user-agent': userAgent, 'content-type': 'application/json' };
	return async (path, body, method = body ? 'POST' : 'GET') => {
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

/** The start of the messages written by messageOf: any other means that someone worked on the branch. */
const OWN_MESSAGE = /^chore: (?:set|update) /;
/** Whether the last commit of a pull request is the one the action wrote: by its name when the text keeps it, else by its message. */
const isOwn = (pull, sha, isOurs) => (memoryOf(pull.body) ? memoryOf(pull.body).commit === sha : isOurs);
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

/** An open pull request is never rewritten, someone may have worked on it: its draft ends on the day, and what it lacks is told. */
async function followOpen(pull, change, github) {
	const shown = change.places.slice(0, WRITTEN_MAX);
	const missing = shown.find(({ path }) => timesIn(pull.body ?? '', `| ${code(`${path}:`).slice(0, -1)}`) < shown.filter((p) => p.path === path).length);
	const done = missing ? { aside: `#${pull.number} is open without every mark of ${missing.path}: write it there by hand` } : {};
	if (!isWaiting(pull) || change.announced) return done;
	await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const title = pull.title.replace(', in force from ', ', since ');
	await github(`/pulls/${pull.number}`, { title, body: (pull.body ?? '').replace(WAITING, 'Announced, and now in force.') }, 'PATCH');
	return { ...done, said: `ready: #${pull.number} ${title}` };
}

/** Whether an open pull request tells another day than the publisher does now. */
const hasMoved = (pull, { from }) => Boolean(from && toldDay(pull) && toldDay(pull) !== from);

const messageOf = (change) => (change.version ? `chore: update ${change.fact} (${change.new})` : `chore: set ${change.fact} to ${change.new}`);

async function commitOf(change, { github, head, files, git }) {
	const tree = await github('/git/trees', { base_tree: head.tree, tree: entriesOf(change, files, git) });
	return github('/git/commits', { message: messageOf(change), tree: tree.sha, parents: [head.sha] });
}

/** The publisher moved the day: the pull request follows, unless someone added a commit to it. */
async function moveOpen(pull, change, { github, branch, head, files, git, today }) {
	const last = await github(`/git/ref/heads/${branch}`);
	const { message } = await github(`/git/commits/${last.object.sha}`);
	if (!isOwn(pull, last.object.sha, message === messageOf(change))) return { aside: `#${pull.number} holds other commits and tells another day: the publisher now gives ${change.from}` };
	const commit = await commitOf(change, { github, head, files, git });
	await github(`/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, 'PATCH');
	if (isWaiting(pull) && !change.announced) await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const { title, body } = pullOf(change, today);
	await github(`/pulls/${pull.number}`, { title, body }, 'PATCH');
	return { said: `moved to ${change.from}: #${pull.number} ${title}`, number: pull.number, commit: commit.sha };
}

/** Opens the pull request of a change, once; on the day an announced value takes effect, takes its draft out of draft. */
async function propose(change, { github, branches, owner, base, head, files, git, today }) {
	const branch = branchOf(change);
	const pull = pullOf(change, today);
	const known = (await github(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}`)).sort((a, b) => b.number - a.number);
	const open = known.find((p) => p.state === 'open');
	if (open) return { number: open.number, ...(await (hasMoved(open, change) ? moveOpen(open, change, { github, branch, head, files, git, today }) : followOpen(open, change, github))) };
	const settled = known.find((p) => !p.merged_at && isSameChange(p, change));
	if (settled) return { aside: `#${settled.number} was closed: the same change is not proposed again` };
	if (branches.includes(branch)) await github(`/git/refs/heads/${branch}`, null, 'DELETE');
	const commit = await commitOf(change, { github, head, files, git });
	await github('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
	try {
		const opened = await github('/pulls', { ...pull, head: branch, base, draft: change.announced });
		return { said: `opened: #${opened.number} ${pull.title}`, number: opened.number, commit: commit.sha };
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
async function mergeOrTell({ number, commit: written }, change, context) {
	const pull = await context.github(`/pulls/${number}`);
	const origin = await context.reader.origin(change.source);
	const memory = memoryOf(pull.body);
	const current = await upToDate(pull, change, written, context);
	if (!current) return { aside: `#${number} is not merged by itself: ${OTHER_COMMITS}` };
	const readings = readingsOf(written ? null : memory, origin, change.announced);
	const done = await automerge(current.pull, change, { ...readings, commit: current.commit }, { ...context, origin });
	if (done.isMerged) await context.github(`/git/refs/heads/${branchOf(change)}`, null, 'DELETE').catch(() => {});
	return done;
}

const CHECKS = 'the job needs "permissions: checks: read" and "statuses: read" to see the checks';
const explained = (error) => (/not accessible/.test(error.message) && error.message.includes('/graphql') ? `${error.message}: ${CHECKS}` : error.status === 403 || error.status === 404 ? `${error.message.replace(/\.$/, '')}. For a pull request ${PERMISSIONS}, and the repository, and its organization if any, must allow it: ${SETTING}` : error.message);

/** Brings the pull requests in line with the changes; returns what was done and what could not be. */
async function tellChanges({ changes, read }, context) {
	const { github, git, inputs } = context;
	const said = [];
	const aside = [];
	const errors = [];
	const refuse = (change, reason) => aside.push({ fact: change.fact, path: change.places[0].path, line: change.places[0].line, reason });
	const { default_branch: base } = await github('');
	const head = { sha: git('rev-parse', 'HEAD').trim(), tree: git('rev-parse', 'HEAD^{tree}').trim() };
	const last = await github(`/git/ref/heads/${base}`);
	if (last.object.sha !== head.sha) {
		for (const change of changes) refuse(change, `not proposed: this run is not on the last commit of ${base}`);
		return { told: said, aside, errors };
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
			const done = await propose(change, { ...context, branches, owner, base, head });
			if (done.said) said.push(done.said);
			if (done.aside) refuse(change, done.aside);
			if (!inputs.automerge || !done.number || done.aside) continue;
			const merged = await mergeOrTell(done, change, { ...context, base, head });
			if (merged.said) said.push(merged.said);
			if (merged.aside) refuse(change, merged.aside);
		} catch (error) {
			errors.push(`${reference}: ${explained(error)}`);
		}
	}
	return { told: said, aside, errors };
}

/** One pass over the marks of the repository. */
export async function update(files, root, inputs, { fetch: send, now, userAgent, wait }) {
	const today = now.toISOString().slice(0, 10);
	const reader = officialReader({ fetch: send, userAgent, today });
	const values = await changesOfMarks(marksOf(files).filter((mark) => !isListMark(mark)), reader);
	const lists = await changesOfLists(files, { fetch: send, userAgent });
	const found = { changes: [...values.changes, ...lists.changes], aside: [...values.aside, ...lists.aside], read: [...values.read, ...lists.read], right: values.right + lists.right };
	const done = inputs.pull && found.read.length ? await tellMarks(found, { files, git: gitIn(root), github: githubFor(inputs, send, userAgent), inputs, now, today, reader, wait }) : { told: [], aside: [], errors: [] };
	const aside = [...found.aside, ...done.aside];
	const findings = found.changes.map(({ places, version, source, ...change }) => ({ ...change, places: places.map(({ edit, isSince, ...place }) => place) }));
	return { findings, aside, right: found.right, withheld: inputs.pullAsked ? 0 : findings.length, told: done.told, errors: done.errors };
}

/** With nothing to change, a token that cannot read the pull requests is no failure: there is nothing to tell. */
async function tellMarks(found, context) {
	try {
		return await tellChanges(found, context);
	} catch (error) {
		return { told: [], aside: [], errors: found.changes.length ? [explained(error)] : [] };
	}
}
