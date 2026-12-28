// Compares the values marked "changedon: <reference>" with the ones in force, and opens one pull request per reference that changed.
// Whatever is not certain is left as it is, and told in the summary.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { changesOfLists } from './lists.mjs';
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

/** The change of one reference, from what its marks call for; null when every place is right. */
function changeOf(reference, official, judged) {
	const values = judged.filter((j) => !j.mark.asked.since);
	const outdated = judged.filter((j) => j.edit);
	const common = { reference, name: official.name, publisher: official.publisher, page: official.page, proof: official.proof };
	if (outdated.length) {
		const value = official.day ?? official.value;
		return { kind: official.day ? 'date' : 'value', ...common, value, from: official.day || official.sinceIsMinimum ? null : official.since, announced: false, places: outdated.map(placeOf) };
	}
	const isSettled = values.length > 0 && judged.every((j) => j.same);
	if (!official.next || !isSettled || values.some((j) => !j.later)) return null;
	return { kind: 'value', ...common, value: official.next.value, from: official.next.from, announced: true, places: judged.filter((j) => j.later).map((j) => placeOf({ mark: j.mark, edit: j.later })) };
}

/** What the marks call for: the changes, and the places left as they are with the reason. */
export async function changesOfMarks(marks, reader) {
	const aside = [];
	const leave = (mark, reason) => aside.push({ reference: mark.reference, path: mark.path, line: mark.line, reason });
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
/** One branch per reference and value. */
export const branchOf = ({ reference, value }) => `${homeOf(reference)}${value}`;

const code = (text) => `\`${text.replaceAll('`', "'").replace(/[\r\n]+/g, ' ')}\``;

const waits = (from) => `Announced, not in force yet: this stays a draft until ${from}. Do not merge it before that day.`;
const dayMark = (from) => `<!-- from ${from} -->`;
const placeCode = (p) => code(`${p.path}:${p.line}`).replaceAll('|', '\\|');

/** The pull request of one change. */
export function pullOf(change, today) {
	const { kind, reference, name, publisher, from, page, proof, announced, places } = change;
	const value = change.told ?? change.value;
	const mark = `${kind === 'list' ? 'changedon-list' : 'changedon'}: ${reference}`;
	const olds = [...new Set(places.filter((p) => !p.isSince).map((p) => p.old))];
	const lines = [
		`**${name}** (${publisher}): **${value}**${from ? `, from ${from}` : ''}.`,
		'',
		...(announced ? [waits(from), ''] : []),
		'| Place | Before | After |',
		'| --- | --- | --- |',
		...places.map((p) => `| ${placeCode(p)} | ${code(p.old)} | ${code(p.new)} |`),
		'',
		`Read on ${today}: ${page}`,
		...(proof ? [`Proof of the version read: ${proof}`] : []),
		'',
		`Only the places marked \`${mark}\` are changed. Closing this pull request keeps your value: the same change is not proposed again.`,
		...(from ? [dayMark(from)] : [])
	];
	const before = kind === 'list' || olds.length !== 1 ? '' : `${olds[0].replace(/[\r\n]+/g, ' ')} to `;
	return { title: `${reference}: ${before}${value}${from ? `, ${announced ? 'in force from' : 'since'} ${from}` : ''}`, body: lines.join('\n') };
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

/** Closes the open pull requests of a reference that no longer tell its value. */
async function closeOutdated(home, wanted, branches, { github, owner }) {
	const closed = [];
	for (const branch of branches.filter((b) => b.startsWith(home) && !b.slice(home.length).includes('/') && b !== wanted)) {
		for (const pull of await github(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`)) {
			await close(pull, 'Closed: this is no longer the value to write here.', github);
			await github(`/git/refs/heads/${branch}`, null, 'DELETE');
			closed.push(`closed: #${pull.number} ${pull.title}`);
		}
	}
	return closed;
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
	const missing = change.places.find(({ path }) => timesIn(pull.body ?? '', `| \`${path}:`) < change.places.filter((p) => p.path === path).length);
	const done = missing ? { aside: `#${pull.number} is open without every mark of ${missing.path}: write it there by hand` } : {};
	if (!pull.draft || change.announced) return done;
	await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const title = pull.title.replace(', in force from ', ', since ');
	await github(`/pulls/${pull.number}`, { title, body: (pull.body ?? '').replace(/^Announced, not in force yet: .*$/m, 'Announced, and now in force.') }, 'PATCH');
	return { ...done, said: `ready: #${pull.number} ${title}` };
}

/** Whether an open pull request tells another day than the publisher does now. */
const hasMoved = (pull, { from }) => Boolean(from && toldDay(pull) && toldDay(pull) !== from);

const messageOf = (change) => (change.told ? `chore: update ${change.reference} (${change.told})` : `chore: set ${change.reference} to ${change.value}`);

async function commitOf(change, { github, head, files, git }) {
	const tree = await github('/git/trees', { base_tree: head.tree, tree: entriesOf(change, files, git) });
	return github('/git/commits', { message: messageOf(change), tree: tree.sha, parents: [head.sha] });
}

/** The publisher moved the day: the pull request follows, unless someone added a commit to it. */
async function moveOpen(pull, change, { github, branch, head, files, git, today }) {
	const last = await github(`/git/ref/heads/${branch}`);
	const { message } = await github(`/git/commits/${last.object.sha}`);
	if (message !== messageOf(change)) return { aside: `#${pull.number} holds other commits and tells another day: the publisher now gives ${change.from}` };
	const commit = await commitOf(change, { github, head, files, git });
	await github(`/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, 'PATCH');
	if (pull.draft && !change.announced) await github('/graphql', { query: READY, variables: { id: pull.node_id } });
	const { title, body } = pullOf(change, today);
	await github(`/pulls/${pull.number}`, { title, body }, 'PATCH');
	return { said: `moved to ${change.from}: #${pull.number} ${title}` };
}

/** Opens the pull request of a change, once; on the day an announced value takes effect, takes its draft out of draft. */
async function propose(change, { github, branches, owner, base, head, files, git, today }) {
	const branch = branchOf(change);
	const pull = pullOf(change, today);
	const known = (await github(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}`)).sort((a, b) => b.number - a.number);
	const open = known.find((p) => p.state === 'open');
	if (open) return hasMoved(open, change) ? moveOpen(open, change, { github, branch, head, files, git, today }) : followOpen(open, change, github);
	const settled = known.find((p) => isSameChange(p, change));
	if (settled) return { aside: `#${settled.number} was ${settled.merged_at ? 'merged' : 'closed'}: the same change is not proposed again` };
	if (branches.includes(branch)) await github(`/git/refs/heads/${branch}`, null, 'DELETE');
	const commit = await commitOf(change, { github, head, files, git });
	await github('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
	try {
		const opened = await github('/pulls', { ...pull, head: branch, base, draft: change.announced });
		return { said: `opened: #${opened.number} ${pull.title}` };
	} catch (error) {
		await github(`/git/refs/heads/${branch}`, null, 'DELETE');
		if (change.announced && error.status === 422) return { aside: `${change.value} is announced for ${change.from}; no draft pull request in this repository, it will be proposed that day` };
		throw error;
	}
}

const explained = (error) => (error.status === 403 || error.status === 404 ? `${error.message.replace(/\.$/, '')}. For a pull request ${PERMISSIONS}, and the repository, and its organization if any, must allow it: ${SETTING}` : error.message);

/** Brings the pull requests in line with the changes; returns what was done and what could not be. */
async function tellChanges({ changes, read }, context) {
	const { github, git, inputs } = context;
	const told = [];
	const aside = [];
	const errors = [];
	const refuse = (change, reason) => aside.push({ reference: change.reference, path: change.places[0].path, line: change.places[0].line, reason });
	const { default_branch: base } = await github('');
	const head = { sha: git('rev-parse', 'HEAD').trim(), tree: git('rev-parse', 'HEAD^{tree}').trim() };
	const last = await github(`/git/ref/heads/${base}`);
	if (last.object.sha !== head.sha) {
		for (const change of changes) refuse(change, `not proposed: this run is not on the last commit of ${base}`);
		return { told, aside, errors };
	}
	const branches = (await github(`/git/matching-refs/heads/${PREFIX}?per_page=100`)).map((ref) => ref.ref.replace('refs/heads/', ''));
	const owner = inputs.repository.split('/')[0];
	for (const reference of read) {
		const change = changes.find((c) => c.reference === reference);
		try {
			if (change?.places.some((p) => WORKFLOWS.test(p.path))) {
				refuse(change, `${change.value} is to be written by hand: the token of a workflow cannot change a workflow file`);
				continue;
			}
			told.push(...(await closeOutdated(homeOf(reference), change ? branchOf(change) : null, branches, { github, owner })));
			if (!change) continue;
			const done = await propose(change, { ...context, branches, owner, base, head });
			if (done.said) told.push(done.said);
			if (done.aside) refuse(change, done.aside);
		} catch (error) {
			errors.push(`${reference}: ${explained(error)}`);
		}
	}
	return { told, aside, errors };
}

const cell = (text) => String(text).replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');

/** The part of the job summary about the marks; empty when the repository has none. */
export function summaryOfMarks({ changes, aside, right }) {
	if (!changes.length && !aside.length && !right) return '';
	const lines = [`Marked values up to date: ${right}.`];
	if (changes.length) {
		lines.push('', '| Marked | Where | Before | After | From |', '| --- | --- | --- | --- | --- |');
		for (const c of changes) for (const p of c.places) lines.push(`| [${cell(c.reference)}](${c.page}) | ${cell(`${p.path}:${p.line}`)} | ${cell(p.old)} | ${cell(p.new)} | ${c.from ?? ''}${c.announced ? ' (announced)' : ''} |`);
	}
	if (aside.length) {
		lines.push('', `Marked and left as they are (${aside.length}):`, '');
		for (const a of aside) lines.push(`- ${cell(a.reference)}, ${cell(a.path)}:${a.line}: ${cell(a.reason)}`);
	}
	return `${lines.join('\n')}\n`;
}

/** One pass over the marks of the repository. */
export async function update(files, root, inputs, { fetch: send, now, userAgent }) {
	const today = now.toISOString().slice(0, 10);
	const values = await changesOfMarks(marksOf(files), officialReader({ fetch: send, userAgent, today }));
	const lists = await changesOfLists(files, { fetch: send, userAgent });
	const found = { changes: [...values.changes, ...lists.changes], aside: [...values.aside, ...lists.aside], read: [...values.read, ...lists.read], right: values.right + lists.right };
	const done = inputs.issue && found.read.length ? await tellMarks(found, { files, git: gitIn(root), github: githubFor(inputs, send, userAgent), inputs, today }) : { told: [], aside: [], errors: [] };
	const aside = [...found.aside, ...done.aside];
	const changes = found.changes.map(({ places, ...change }) => ({ ...change, places: places.map(({ edit, isSince, ...place }) => place) }));
	return { changes, aside, told: done.told, errors: done.errors, summary: summaryOfMarks({ ...found, aside }) };
}

/** With nothing to change, a token that cannot read the pull requests is no failure: there is nothing to tell. */
async function tellMarks(found, context) {
	try {
		return await tellChanges(found, context);
	} catch (error) {
		return { told: [], aside: [], errors: found.changes.length ? [explained(error)] : [] };
	}
}
