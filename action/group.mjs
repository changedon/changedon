// One pull request for the values one publisher changes on the same day: two values or more, each with its box.
// Its text is its memory: a line per value, with the days it was read, and the commit the action wrote.
import { createHash } from 'node:crypto';
import { signed } from './attribution.mjs';
import { CHANGED, gapLine, isToRead, JUST_WRITTEN, mergePull, readingsOf, traceLines, traceOf, valueRefusal } from './automerge.mjs';
import { isUnreached } from './confirm.mjs';
import { close, commitOf, headQuery, holdsToday, isConflicting, isSameChange, isSameTime, isWaiting, markReady, noDraft, open, waits } from './pulls.mjs';
import { proofOf, reportOf } from './steps.mjs';
import { code, plural } from '../client/src/check/finding.mjs';
import { readReference } from '../client/src/check/official.mjs';
import { branchOf, homeOf, LABEL, PREFIX } from '../client/src/check/telling.mjs';

const HOME = `${PREFIX}group/`;
/** A text GitHub still takes: the values over it have their own pull request. */
const VALUES_MAX = 50;
const ROWS_MAX = 100;
const DAY = '\\d{4}-\\d{2}-\\d{2}';
const LINE = new RegExp(`^\\s*[-*] \\[([ xX])\\] .*<!-- value (\\S+) (\\S+) (${DAY}) (?:unread|read (${DAY}) to (${DAY})) -->\\s*$`);
const BLOCK = /<!-- group start -->[\s\S]*?<!-- group (\w+), commit (\w+)(?:, after (\w+))? -->/;
const STATE = /<!-- state -->\r?\n.*/;
const TITLE = /^\d+ values? of .+, (?:in force from|since) \d{4}-\d{2}-\d{2}$/;

/** The branch names the publisher and the day, never the values: one that is read later finds it. */
export const groupOf = ({ publisher, from }) => `${homeOf(`group/${publisher}`)}${from}`;
const isValue = ({ version, fact }) => !version && Boolean(readReference(fact)?.code);

/** What a mark holds; one someone spoiled is taken as it is. */
function decoded(text) {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** The values a text holds, one per box. */
export function valuesIn(body) {
	return (body ?? '').split(/\r?\n/).flatMap((text) => {
		const [, box, fact, value, from, first = null, last = null] = LINE.exec(text) ?? [];
		return box ? [{ fact: decoded(fact), value: decoded(value), from, first, last, isKept: box !== ' ', text }] : [];
	});
}

/** Whether a box tells this change; a day the publisher no longer gives changes nothing to it. */
const isOf = (line, change) => line.fact === change.fact && line.value === String(change.new) && (!change.from || isSameTime(line.from, change.from));
const plain = (text) => String(text).replace(/[\s[\]<>`|*_@]+/g, ' ').trim();

function lineOf({ change, first, last }) {
	const { fact, name, old, new: value, from, page, proof } = change;
	const read = first ? `read ${first} to ${last}` : 'unread';
	return `- [x] ${code(fact)}: ${old ? `${code(old)} to ` : ''}${code(value)}, [${plain(name)}](${page})${proof ? `, [proof](${proof})` : ''} <!-- value ${encodeURIComponent(fact)} ${encodeURIComponent(value)} ${from} ${read} -->`;
}

const placesOf = (members) => members.flatMap(({ change }) => change.places);
const digestOf = (members) => createHash('sha256').update(JSON.stringify(members.map(({ change }) => [change.fact, String(change.new), change.places.map((p) => p.path).sort()]).sort())).digest('hex').slice(0, 12);
const isAnnounced = (members) => members.some(({ change }) => change.announced);
const whenOf = (members, { from }) => `${isAnnounced(members) ? 'in force from' : 'since'} ${from}`;

const titleOf = (members, key) => `${plural(members.length, 'value')} of ${key.publisher}, ${whenOf(members, key)}`;
const messageOf = (members, key) => [`chore: set ${plural(members.length, 'value')} ${whenOf(members, key)}`, '', ...members.map(({ change }) => `${change.fact} to ${change.new}`)].join('\n');

/** The part of the text the action writes; `refused` are the lines someone unchecked, left as they are. */
function blockOf({ members, refused, state, commit, after }, key) {
	const places = placesOf(members);
	const checks = members.flatMap(({ change }) => [`- ${proofOf(change)[1]} [Report a wrong value](${reportOf(change)}).`]);
	return [
		'<!-- group start -->',
		`**${plain(key.publisher)}**, ${whenOf(members, key)}:`,
		'',
		...members.map(lineOf),
		...refused.map((line) => line.text.trimEnd()),
		'',
		'| Where | Old | New |',
		'| --- | --- | --- |',
		...places.slice(0, ROWS_MAX).map((p) => `| ${code(`${p.path}:${p.line}`)} | ${code(p.old)} | ${code(p.new)} |`),
		...(places.length > ROWS_MAX ? [`| ${plural(places.length - ROWS_MAX, 'more place')} | | |`] : []),
		'',
		'Uncheck a value to keep yours: the next run takes it out, and does not propose it again. Closing this pull request does so for every value it holds.',
		'',
		...(isAnnounced(members) ? [waits(key.from), ''] : []),
		'<!-- state -->',
		state,
		'',
		'<details><summary>To check each value</summary>',
		'',
		...checks,
		'',
		'</details>',
		'',
		`<!-- group ${digestOf(members)}, commit ${commit}${after ? `, after ${after}` : ''} -->`
	].join('\n');
}

function memoryOf(body) {
	const [, digest, commit, after] = BLOCK.exec(body ?? '') ?? [];
	return commit ? { digest, commit, after } : null;
}

const notMerged = (reason) => `Not merged by itself: ${reason}.`;
/** What the text says of the merge; nothing when the workflow did not ask for one. */
function stateOf(members, { inputs }) {
	if (!inputs.automerge) return '';
	const held = members.filter((m) => m.refusal);
	const reasons = [...new Set(held.map((m) => m.refusal))];
	return notMerged(reasons.length ? reasons.map((reason) => `${held.filter((m) => m.refusal === reason).map((m) => code(m.change.fact)).join(', ')}: ${reason}`).join('; ') : JUST_WRITTEN);
}
const mergedState = (members) => `Merged by itself, checks green: ${members.map(({ change, first, last }) => `${code(change.fact)} read at the publisher on ${first} and ${last}, ${gapLine(change).toLowerCase()}`).join('; ')}.`;

/** The days a value was read and what keeps it from merging by itself, when the workflow asks for merges. */
async function judged(change, line, context) {
	if (!context.inputs.automerge) return { change, first: null, last: null, refusal: null };
	const origin = await context.reader.origin(change.source);
	const undone = context.undone.get(change.fact);
	const readings = readingsOf(line, origin, change.announced);
	return { change, ...readings, refusal: valueRefusal(change, readings, { ...context, origin, undone }), isToRead: isToRead(change, { ...context, origin, undone }) };
}

/** The values that write apart from each other: two references marked on one number would spoil it. */
function apart(members, taken = []) {
	const kept = [...taken];
	const overlaps = (a, b) => a.path === b.path && a.edit.start < b.edit.end && b.edit.start < a.edit.end;
	for (const member of members) {
		if (kept.length < VALUES_MAX && !member.change.places.some((a) => placesOf(kept).some((b) => overlaps(a, b)))) kept.push(member);
	}
	return kept.slice(taken.length);
}

async function openGroup(branch, arrivals, out, context) {
	const { github, branches, refuse, inputs } = context;
	const sure = [];
	for (const change of arrivals) {
		if (!(await context.doubt(change))) sure.push(await judged(change, null, context));
	}
	const members = apart(sure.filter((m) => !m.isToRead));
	if (members.length < 2) return;
	for (const { change } of members) out.done.add(change.fact);
	if (branches.includes(branch)) await github(`/git/refs/heads/${branch}`, null, 'DELETE');
	const key = members[0].change;
	const commit = await commitOf(placesOf(members), messageOf(members, key), context);
	const text = signed({ title: titleOf(members, key), body: blockOf({ members, refused: [], state: stateOf(members, context), commit: commit.sha }, key) }, inputs);
	const opened = await open(branch, commit, text, isAnnounced(members), context);
	if (!opened) for (const { change } of members) refuse(change, noDraft(change));
	else tellOpened(opened.number, text.title, members, out, context);
}

function tellOpened(number, title, members, out, { refuse }) {
	out.said.push(`opened: #${number} ${title}`);
	for (const { change, refusal } of members) if (refusal) refuse(change, `#${number} is not merged by itself: ${refusal}`);
}

/** Why nothing is to be written in an open pull request today, or null; `isLasting` when someone has to act. */
async function frozenBy(pull, held, kept, { base, reader, doubt }) {
	const memory = memoryOf(pull.body);
	if (!memory) return { reason: 'its list was taken out of its text: write it there by hand', isLasting: true };
	if (![memory.commit, memory.after].includes(pull.head.sha)) return { reason: 'it holds other commits: it is not written again, a change is yours to write there', isLasting: true };
	if (pull.base.ref !== base) return { reason: `it targets ${pull.base.ref}, not ${base}`, isLasting: true };
	for (const { fact } of held) if ((await reader.value(fact)).unread) return { reason: `${fact} could not be read today` };
	for (const { change } of kept) {
		const said = await doubt(change);
		if (isUnreached(said)) return { reason: said };
	}
	return null;
}

const boxesOf = (body) => JSON.stringify(valuesIn(body).map(({ fact, value, isKept }) => [fact, value, isKept]));

/** Whether nobody pushed, closed or used a box since the pull request was read; what was written around the list is taken up. */
async function isUntouched(pull, github) {
	const now = await github(`/pulls/${pull.number}`);
	if (now.head.sha !== pull.head.sha || now.state !== pull.state || boxesOf(now.body) !== boxesOf(pull.body)) return false;
	Object.assign(pull, { body: now.body, title: now.title });
	return true;
}

/** Writes the text when it changed; the title too, unless someone gave it another one. */
async function writeText(pull, body, title, github) {
	const isOurs = TITLE.test(pull.title) && title !== pull.title;
	if (body === pull.body && !isOurs) return;
	await github(`/pulls/${pull.number}`, { body, ...(isOurs ? { title } : {}) }, 'PATCH');
	Object.assign(pull, { body, ...(isOurs ? { title } : {}) });
}

const isLast = async (branch, sha, github) => (await github(`/git/ref/heads/${branch}`)).object.sha === sha;

/** Writes the branch again, on the last commit of the default branch; the text first, which names both commits if the run stops between the two. */
async function writeAgain(pull, branch, members, refused, key, context) {
	const { github } = context;
	const commit = await commitOf(placesOf(members), messageOf(members, key), context);
	// Writing the commit takes seconds: someone may have pushed, or used a box, meanwhile.
	if (!(await isUntouched(pull, github))) return false;
	const block = blockOf({ members, refused, state: stateOf(members, context), commit: commit.sha, after: pull.head.sha }, key);
	await writeText(pull, pull.body.replace(BLOCK, () => block), titleOf(members, key), github);
	if (!(await isLast(branch, pull.head.sha, github))) return false;
	await github(`/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, 'PATCH');
	return true;
}

async function isToWrite(pull, members, context) {
	if (memoryOf(pull.body).digest !== digestOf(members) || memoryOf(pull.body).commit !== pull.head.sha) return true;
	if (!context.inputs.automerge) return isConflicting(pull.number, context);
	return ['behind', 'dirty'].includes(pull.mergeable_state) || !(await holdsToday(pull, placesOf(members), context));
}

const namesOf = (members) => members.map(({ change }) => change.fact).join(', ');

/** Merges a group whose every value is ready, or returns what stands in the way. */
async function mergeGroup(pull, members, context) {
	if (members.some((m) => m.refusal)) return members.find((m) => m.refusal).refusal;
	const trace = traceOf(members.flatMap((m) => [`${m.change.fact}:`, ...traceLines(m.change, m), '']));
	return mergePull(pull, pull.head.sha, trace, { ...context, isStill: () => isUntouched(pull, context.github) });
}

/** The values to hold from now on: when some are ready to merge, the ones that wait leave, and the ones that arrive do not join. */
async function membersOf(kept, arrivals, context) {
	const { doubt } = context;
	const held = [];
	for (const { change, line } of kept) if (!(await doubt(change))) held.push(await judged(change, line, context));
	const fit = apart(held.filter((m) => !m.isToRead));
	const ready = context.inputs.automerge ? fit.filter((m) => !m.refusal) : [];
	if (ready.length) return { members: ready, joined: [] };
	const sure = [];
	for (const change of arrivals) if (!(await doubt(change))) sure.push(await judged(change, null, context));
	const joined = apart(sure.filter((m) => !m.isToRead), fit);
	return { members: [...fit, ...joined], joined };
}

/** Closes a group that holds nothing more to write; false when someone touched it. */
async function closeEmpty(pull, branch, refused, out, { github }) {
	if (!(await isUntouched(pull, github))) return false;
	// A box still checked in a closed pull request is a refusal: the values that left are taken out of the text first.
	await writeText(pull, pull.body.split(/\r?\n/).filter((text) => !LINE.test(text) || refused.some((line) => line.text === text)).join('\n'), pull.title, github);
	await close(pull, 'Closed: no value is left to write here.', github);
	if (await isLast(branch, pull.head.sha, github)) await github(`/git/refs/heads/${branch}`, null, 'DELETE');
	out.said.push(`closed: #${pull.number} ${pull.title}`);
	return true;
}

/** Merges a group that is ready, and writes in its text what was done or what stands in the way. */
async function mergeOrTell(pull, branch, members, refused, out, context) {
	const { github, refuse, inputs } = context;
	const reason = inputs.automerge ? await mergeGroup(pull, members, context) : null;
	const isMerged = inputs.automerge && !reason;
	if (isMerged) {
		pull.state = 'closed';
		out.said.push(`merged: #${pull.number} ${namesOf(members)}`);
	} else if (reason) for (const m of members) refuse(m.change, `#${pull.number} is not merged by itself: ${m.refusal ?? reason}`);
	// Someone may have used a box while the checks were read: it is never written over.
	if (reason !== CHANGED && (await isUntouched(pull, github))) {
		const state = isMerged ? mergedState(members) : inputs.automerge && !members.some((m) => m.refusal) ? notMerged(reason) : stateOf(members, context);
		const block = blockOf({ members, refused, state, commit: pull.head.sha, after: memoryOf(pull.body).after }, members[0].change);
		await writeText(pull, pull.body.replace(BLOCK, () => block), titleOf(members, members[0].change), github);
	}
	if (isMerged) await github(`/git/refs/heads/${branch}`, null, 'DELETE').catch(() => {});
}

/** Leaves an open pull request as it is, and says why: its values are not proposed elsewhere, even when their day moved. */
async function leave(pull, held, { reason, isLasting }, free, out, { github, refuse, inputs }) {
	for (const change of free.filter((one) => held.some((line) => isOf(line, one)))) {
		out.done.add(change.fact);
		refuse(change, `#${pull.number}: ${reason}`);
	}
	if (isLasting && (await isUntouched(pull, github))) await writeText(pull, (pull.body ?? '').replace(STATE, () => `<!-- state -->\n${inputs.automerge ? 'Not merged by itself' : 'Not written again'}: ${reason}.`), pull.title, github);
}

/** Keeps an open group in line with the marks, the boxes and the publisher, then merges it when it can. */
async function followGroup(branch, { number }, free, out, context) {
	const { github, refuse } = context;
	const pull = await github(`/pulls/${number}`);
	const lines = valuesIn(pull.body);
	const arriving = [];
	const stop = (change, reason) => {
		out.done.add(change.fact);
		refuse(change, reason);
	};
	for (const change of free) {
		const isHere = groupOf(change) === branch;
		const told = lines.filter((line) => isOf(line, change));
		// The boxes were read from a list a moment ago: what this text says now comes first, even of a value whose day moved.
		if (told.length && !told.some((line) => line.isKept)) stop(change, uncheckedIn(number));
		else if (pull.state !== 'open' && (isHere || told.length)) stop(change, `#${number}: ${CHANGED}`);
		else if (isHere) arriving.push(change);
	}
	if (pull.state !== 'open') return;
	const held = lines.filter((line) => line.isKept);
	const kept = held.flatMap((line) => arriving.filter((change) => isOf(line, change)).slice(0, 1).map((change) => ({ line, change })));
	const arrivals = arriving.filter((change) => !kept.some((k) => k.change === change));
	const frozen = await frozenBy(pull, held, kept, context);
	if (frozen) return void (await leave(pull, held, frozen, free, out, context));
	const { members, joined } = await membersOf(kept, arrivals, context);
	const gone = held.filter((line) => !members.some(({ change }) => isOf(line, change)));
	const finish = () => members.forEach(({ change }) => out.done.add(change.fact));
	const refused = lines.filter((line) => !line.isKept && !members.some(({ change }) => isOf(line, change)));
	const stopAll = () => {
		const isTold = (change) => groupOf(change) === branch || lines.some((line) => isOf(line, change));
		for (const change of free) if (!out.done.has(change.fact) && isTold(change)) stop(change, `#${number}: ${CHANGED}`);
	};
	if (!members.length) return (await closeEmpty(pull, branch, refused, out, context)) ? undefined : stopAll();
	const key = members[0].change;
	if (isWaiting(pull) && !isAnnounced(members)) {
		await markReady(pull, github);
		out.said.push(`ready: #${number} ${titleOf(members, key)}`);
	}
	if (!(await isToWrite(pull, members, context))) {
		finish();
		return void (await mergeOrTell(pull, branch, members, refused, out, context));
	}
	if (await writeAgain(pull, branch, members, refused, key, context)) {
		finish();
		const moves = [joined.length && `in: ${namesOf(joined)}`, gone.length && `out: ${gone.map((line) => line.fact).join(', ')}`, refused.length && `unchecked: ${refused.map((line) => line.fact).join(', ')}`].filter(Boolean).join('; ');
		out.said.push(`written again: #${number} ${pull.title}${moves && ` (${moves})`}`);
		return;
	}
	// A value that was to leave may be the one someone just refused: nothing is proposed of this group today.
	stopAll();
}

const PAGES_MAX = 10;

/** Every page of a list, as far as asked. */
async function pagesOf(path, github, most = Infinity) {
	const found = [];
	for (let page = 1; page <= most; page += 1) {
		const listed = await github(`${path}&per_page=100&page=${page}`);
		found.push(...listed);
		if (listed.length < 100) break;
	}
	return found;
}

/** The pull requests the action labelled; for a token that cannot list the issues, the last ones closed, by their branch. */
async function labelled({ github, inputs }) {
	try {
		const listed = await pagesOf(`/issues?state=all&labels=${LABEL}`, github);
		return listed.filter((issue) => issue.pull_request).map((issue) => ({ ...issue, merged_at: issue.pull_request.merged_at }));
	} catch (error) {
		if (error.status !== 403 && error.status !== 404) throw error;
		return (await pagesOf('/pulls?state=closed&sort=created&direction=desc', github, PAGES_MAX)).filter(({ head }) => head.ref.startsWith(HOME) && head.repo?.full_name === inputs.repository);
	}
}

const uncheckedIn = (number) => `it was unchecked in #${number}: the same change is not proposed again`;

/** What the groups before say of a change: `refused`, by a box or a pull request closed, or `undone`, the one that merged it. */
function pastOf(change, pulls) {
	const told = pulls.flatMap((pull) => valuesIn(pull.body).filter((line) => isOf(line, change)).map((line) => ({ pull, line })));
	const unchecked = told.find(({ line }) => !line.isKept);
	if (unchecked) return { refused: uncheckedIn(unchecked.pull.number) };
	const closed = told.find(({ pull }) => pull.state !== 'open' && !pull.merged_at);
	if (closed) return { refused: `#${closed.pull.number} was closed: the same change is not proposed again` };
	return { undone: told.find(({ pull }) => pull.merged_at)?.pull.number };
}

/** Sorts a change: refused by someone, alone in a pull request of its own, or one a group may hold. */
async function sortChange(change, past, out, { github, owner, refuse }) {
	const own = await github(`/pulls?state=all&${headQuery(owner, branchOf(change))}`);
	const { refused, undone } = pastOf(change, past);
	const merged = undone ?? own.find((pull) => pull.merged_at && isSameChange(pull, change))?.number;
	if (merged) out.undone.set(change.fact, merged);
	if (own.some((pull) => pull.state === 'open')) {
		if (refused) out.barred.set(change.fact, refused);
		return false;
	}
	if (refused) {
		out.done.add(change.fact);
		refuse(change, refused);
		return false;
	}
	return !own.some((pull) => !pull.merged_at && isSameChange(pull, change));
}

/** Brings the pull requests of several values in line; `done` are the references nothing more is to be done for, `undone` the merges someone reversed, `barred` the ones refused that no run merges. */
export async function tellGroups(changes, context) {
	const { github, branches, owner, inputs, explained, isUnasked } = context;
	const out = { done: new Set(), undone: new Map(), barred: new Map(), said: [], errors: [], withheld: 0 };
	const values = changes.filter(isValue);
	/** One address that fails costs the values it was asked for, for this run. */
	const orSkip = async (name, of, act) => {
		try {
			return await act();
		} catch (error) {
			for (const change of of) out.done.add(change.fact);
			if (isUnasked(error, inputs)) out.withheld += of.length;
			else out.errors.push(`${name}: ${explained(error)}`);
			return null;
		}
	};
	const isLeft = (change) => !out.done.has(change.fact);
	// The ones already open come first: what they hold is not opened again under another day.
	const homes = [...new Set([...branches.filter((branch) => branch.startsWith(HOME)), ...values.filter(({ from }) => from).map(groupOf)])];
	const byHome = new Map();
	for (const branch of homes) {
		const pulls = await orSkip(branch.slice(PREFIX.length), values.filter((change) => change.from && groupOf(change) === branch), () => github(`/pulls?state=all&${headQuery(owner, branch)}`));
		if (pulls) byHome.set(branch, pulls);
	}
	const known = [...byHome.values()].flat();
	const others = values.some(isLeft) ? await orSkip('pull requests', values.filter(isLeft), () => labelled(context)) : [];
	const past = [...known, ...(others ?? []).filter((pull) => !known.some((k) => k.number === pull.number))].sort((a, b) => b.number - a.number);
	const free = [];
	for (const change of values.filter(isLeft)) if (await orSkip(change.fact, [change], () => sortChange(change, past, out, context))) free.push(change);
	for (const [branch, pulls] of byHome) {
		const left = free.filter(isLeft);
		const arriving = left.filter((change) => groupOf(change) === branch);
		const current = pulls.find((pull) => pull.state === 'open');
		const told = { ...context, undone: out.undone };
		if (current) await orSkip(branch.slice(PREFIX.length), arriving, () => followGroup(branch, current, left, out, told));
		else if (arriving.length > 1) await orSkip(branch.slice(PREFIX.length), arriving, () => openGroup(branch, arriving, out, told));
	}
	return out;
}
