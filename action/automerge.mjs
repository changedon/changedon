// Lets the pull request of a marked value or list merge by itself when four conditions hold: the source is read at its publisher,
// the value was read the same on several days, the gap with the old one is small, and the checks of the repository are green.
// The condition that fails is told in the pull request, which then stays one to read.
// The merge is made here and not left to the auto-merge of GitHub, which waits for the required checks only and would stay on when a condition falls.
import { code, PLACES_MAX, plural } from '../client/src/check/finding.mjs';

export const DAYS_DEFAULT = 2;
export const GAP_DEFAULT = 20;
/** The share of its lines a list may lose. */
const LOSS_MAX = 0.25;
const DAY_MS = 86_400_000;
/** A check of an app that has not reported yet cannot be seen: every one gets the time to start. */
const AGE_MIN_MS = 3_600_000;
export const STATE_TRIES = 4;
export const STATE_PAUSE_MS = 3000;

const DAY = '\\d{4}-\\d{2}-\\d{2}';
const MARKER = new RegExp(`<!-- read (?:never|(${DAY}) to (${DAY})), commit (\\w+) -->`);
const SECTION = new RegExp(`\\n*<!-- automerge -->[\\s\\S]*?${MARKER.source}`);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const percent = (share) => `${Number((share * 100).toFixed(1))} %`;

/** What the pull request remembers: the days its value was read in a row, none while it is only announced, and the commit the action wrote. */
export function memoryOf(body) {
	const [, first = null, last = null, commit] = MARKER.exec(body ?? '') ?? [];
	return commit ? { first, last, commit } : null;
}

/** The text of a pull request with the section of the merge replaced; what someone wrote around it stays. */
export function withSection(body, said, { first, last, commit }) {
	const section = `\n\n<!-- automerge -->\n${said}\n\n<!-- read ${first ? `${first} to ${last}` : 'never'}, commit ${commit} -->`;
	return SECTION.test(body ?? '') ? body.replace(SECTION, () => section) : `${body ?? ''}${section}`;
}

/** The days in a row the value was read, this run included: a day missed, a relay, or a value not in force yet, starts them again. */
export function readingsOf(memory, { lastRead, every, isPublisher = true }, announced) {
	if (announced || !lastRead || !isPublisher) return { first: null, last: null };
	const isNext = memory?.last && lastRead >= memory.last && daysBetween(memory.last, lastRead) <= every;
	return { first: isNext ? memory.first : lastRead, last: lastRead };
}

/** The widest gap of a change, as a share of the old number; null when one of its places has no number to compare. */
export function gapOf({ new: value, places }) {
	const gaps = places.filter((p) => !p.isSince).map(({ edit }) => (edit.was === undefined ? (edit.gap ?? null) : Number(edit.was) === 0 ? Infinity : Math.abs(Number(value) - Number(edit.was)) / Math.abs(Number(edit.was))));
	return gaps.length && gaps.every((gap) => gap !== null && !Number.isNaN(gap)) ? Math.max(...gaps) : null;
}

/** Why the gap forbids the merge, or null. */
export function gapRefusal(change, maxGap) {
	if (change.announced) return `it is announced for ${change.from} and not in force yet`;
	const gap = gapOf(change);
	if (gap === null) return 'only a day changes, and there is no number to compare';
	if (gap > maxGap / 100 + 1e-9) return `the gap with the old value is ${gap === Infinity ? 'without measure, from zero' : percent(gap)}, over the ${maxGap} % allowed`;
	const lost = Math.max(0, ...change.places.map(({ edit }) => edit.lost ?? 0));
	return lost > LOSS_MAX ? `the list loses ${percent(lost)} of its lines, over the ${percent(LOSS_MAX)} allowed` : null;
}

/** Why the source forbids the merge, or null. */
export function sourceRefusal(origin, today) {
	if (origin.reason) return `its source could not be read: ${origin.reason}`;
	if (!origin.isPublisher) return 'its source is not known to be read at the publisher itself';
	const age = daysBetween(origin.lastRead, today);
	return !(age <= origin.every) ? `the publisher was last read on ${origin.lastRead}` : null;
}

/** What stands in the way in the readings, or null. */
export const waitOf = ({ first, last }, days) =>
	daysBetween(first, last) + 1 >= days ? null : `the same value must be read at the publisher ${days} days in a row; first read on ${first}, last on ${last}`;

const GREEN = new Set(['SUCCESS']);
const SILENT = new Set(['SKIPPED', 'NEUTRAL']);
const RUNNING = new Set(['PENDING', 'EXPECTED']);

const stateIn = ({ status, conclusion }) => (status === 'COMPLETED' ? conclusion : 'PENDING');

/** A later run of a workflow, with the red or unfinished checks of the one before that it did not run again. */
function replacing(before, suite) {
	const again = new Set(suite.checkRuns.nodes.filter((run) => !SILENT.has(stateIn(run))).map((run) => run.name));
	const left = (before?.checkRuns.nodes ?? []).filter((run) => !again.has(run.name) && !GREEN.has(stateIn(run)) && !SILENT.has(stateIn(run)));
	return left.length ? { ...suite, checkRuns: { ...suite.checkRuns, nodes: [...suite.checkRuns.nodes, ...left] } } : suite;
}

/** The last run of each workflow for each event, a skipped one never hiding another; the ones kept for an approval have not run. */
function lastSuites(suites) {
	const last = new Map();
	const isHeld = (suite) => suite.conclusion === 'ACTION_REQUIRED' && suite.workflowRun;
	for (const suite of suites.filter((s) => !isHeld(s)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
		const key = suite.workflowRun ? `${suite.workflowRun.workflow.databaseId} ${suite.workflowRun.event}` : suite;
		if (!last.has(key) || !SILENT.has(stateIn(suite))) last.set(key, replacing(last.get(key), suite));
	}
	return { last: [...last.values()], held: suites.filter(isHeld).map((suite) => suite.workflowRun.workflow) };
}

/** The checks of a commit, sorted: { green, silent, running, failed, held } hold names; held are the workflows GitHub keeps for an approval. */
export function checksOf(suites, statuses = []) {
	const sorted = { green: [], silent: [], running: [], failed: [], held: [] };
	const sort = (name, state) => sorted[GREEN.has(state) ? 'green' : SILENT.has(state) ? 'silent' : RUNNING.has(state) ? 'running' : 'failed'].push(name);
	const { last, held } = lastSuites(suites);
	for (const { context, state } of statuses) sort(context, state);
	for (const suite of last) {
		for (const run of suite.checkRuns.nodes) sort(run.name, stateIn(run));
		// A workflow whose next jobs do not exist yet shows green checks only: its suite says whether it has ended.
		const name = suite.workflowRun?.workflow.name;
		if (name && !GREEN.has(stateIn(suite))) sort(name, stateIn(suite));
	}
	const ran = new Set(last.filter((suite) => !SILENT.has(stateIn(suite))).map((suite) => suite.workflowRun?.workflow.databaseId));
	sorted.held = [...new Set(held.filter((workflow) => !ran.has(workflow.databaseId)).map((workflow) => workflow.name))];
	return { ...sorted, hasHeld: held.length > 0 };
}

/** Why the checks forbid the merge, or null. */
export function checksRefusal({ checks, required, state, review }) {
	const missing = required.filter((name) => !checks.green.includes(name) && !checks.silent.includes(name));
	const awaited = [...new Set([...missing, ...checks.running])];
	if (checks.failed.length) return `a check is not green: ${[...new Set(checks.failed)].join(', ')}`;
	if (checks.held.length) return `GitHub holds a workflow until someone approves it, as it does for a pull request opened with the default token: ${checks.held.join(', ')}. Give "token" a token of your own`;
	if (awaited.length) return `it waits for the checks: ${awaited.join(', ')}; the next run looks again`;
	if (!checks.green.length) return 'no check ran on it, and a repository without a check never merges by itself';
	if (review === 'CHANGES_REQUESTED') return 'a review asks for changes';
	if (review === 'REVIEW_REQUIRED') return 'it waits for a review';
	// GitHub calls a pull request unstable when a workflow it holds has run by another event; for any other reason, a check was missed here.
	return ['CLEAN', 'HAS_HOOKS', ...(checks.hasHeld ? ['UNSTABLE'] : [])].includes(state) ? null : `GitHub does not let it merge: ${String(state).toLowerCase()}`;
}

const PAGE = 100;
const STATE = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) {
	squashMergeAllowed mergeCommitAllowed
	pullRequest(number: $number) { headRefOid isDraft mergeStateStatus reviewDecision
		timelineItems(last: 1, itemTypes: READY_FOR_REVIEW_EVENT) { nodes { ... on ReadyForReviewEvent { createdAt } } }
		commits(last: 1) { totalCount nodes { commit { oid committedDate
			status { contexts { context state } }
			checkSuites(first: ${PAGE}) { totalCount nodes { createdAt status conclusion workflowRun { event workflow { databaseId name } }
				checkRuns(first: ${PAGE}) { totalCount nodes { name status conclusion } } } } } } } } } }`;

/** GitHub works out whether a pull request can merge after the first question: it is asked again while it does not know. */
async function stateOf(number, { github, inputs, wait }) {
	const [owner, name] = inputs.repository.split('/');
	for (let tries = 1; ; tries += 1) {
		const { data } = await github('/graphql', { query: STATE, variables: { owner, name, number } });
		const { pullRequest, ...repository } = data.repository;
		if (pullRequest.mergeStateStatus !== 'UNKNOWN' || tries === STATE_TRIES) return { ...pullRequest, repository };
		await wait(STATE_PAUSE_MS);
	}
}

/** The checks the default branch requires, by its protection or its rules; a plan without rules has none. */
async function requiredOn(base, github) {
	const { protection } = await github(`/branches/${encodeURIComponent(base)}`);
	const rules = await github(`/rules/branches/${encodeURIComponent(base)}`).catch((error) => {
		if (error.status === 403 || error.status === 404) return [];
		throw error;
	});
	const ruled = rules.filter((rule) => rule.type === 'required_status_checks').flatMap((rule) => rule.parameters.required_status_checks.map((check) => check.context));
	return [...new Set([...(protection?.required_status_checks?.contexts ?? []), ...ruled])];
}

/** What a merge tells of one value: the old, the new, the readings and the proof. */
export function traceLines(change, { first, last }) {
	const lines = change.places.map((p) => `${p.path}:${p.line}: ${p.old} to ${p.new}`);
	return [...lines, '', `${change.name}${change.from ? `, since ${change.from}` : ''}`, `Read at ${change.publisher} on ${first} and ${last}: ${change.page}`, ...(change.proof ? [`Proof: ${change.proof}`] : []), gapLine(change)];
}

export const gapLine = (change) => `Gap: ${percent(gapOf(change))}`;
/** The trace a merge leaves in the history. */
export const traceOf = (lines) => [...lines, 'Merged by the changedon action.'].join('\n');

const undoneBy = (undone) => (undone ? `#${undone} already merged this change and the old value is back: someone may have undone it on purpose` : null);

/** Why a value does not merge by itself today, whatever its pull request is, or null. */
export const valueRefusal = (change, readings, { inputs, origin, today, undone, barred }) => barred ?? undoneBy(undone) ?? gapRefusal(change, inputs.maxGap) ?? sourceRefusal(origin, today) ?? waitOf(readings, inputs.automergeDays);

/** Whether a value waits for someone to read it: another day changes nothing to it. */
export const isToRead = (change, { inputs, origin, undone }) => Boolean(undoneBy(undone) ?? gapRefusal({ ...change, announced: false }, inputs.maxGap) ?? (!origin.reason && !origin.isPublisher));

/** Merges a pull request whose last commit is the one the action wrote, or returns what stands in the way; `isStill` looks a last time, right before. */
export async function mergePull(pull, commit, trace, context) {
	const { github, base, now, isStill = async () => true } = context;
	if (pull.base.ref !== base) return `it targets ${pull.base.ref}, not ${base}`;
	const state = await stateOf(pull.number, context);
	const [{ commit: last }] = state.commits.nodes;
	if (state.headRefOid !== commit || last.oid !== commit || state.commits.totalCount !== 1) return OTHER_COMMITS;
	const since = Math.max(...[last.committedDate, ...state.timelineItems.nodes.map((ready) => ready.createdAt)].map((time) => Date.parse(time)));
	if (now - since < AGE_MIN_MS) return JUST_WRITTEN;
	if (state.isDraft) return 'it is a draft';
	const { checkSuites: suites } = last;
	if ([suites, ...suites.nodes.map((suite) => suite.checkRuns)].some(({ totalCount }) => totalCount > PAGE)) return 'it has more checks than are read';
	const refused = checksRefusal({ checks: checksOf(suites.nodes, last.status?.contexts), required: await requiredOn(base, github), state: state.mergeStateStatus, review: state.reviewDecision });
	if (refused) return refused;
	const method = state.repository.squashMergeAllowed ? 'squash' : state.repository.mergeCommitAllowed ? 'merge' : 'rebase';
	const written = method === 'rebase' ? {} : { commit_title: `${pull.title} (#${pull.number})`, commit_message: trace };
	if (!(await isStill())) return CHANGED;
	await github(`/pulls/${pull.number}/merge`, { sha: commit, merge_method: method, ...written }, 'PUT');
	return null;
}

export const CHANGED = 'it changed during this run: the next one looks again';
export const JUST_WRITTEN = 'it was written, or left its draft, less than an hour ago, and a check may not have started; the next run looks again';
export const OTHER_COMMITS = 'it holds something else than what the action writes today';

/** Merges an open pull request, or writes in it what stands in the way. */
export async function automerge(pull, change, memory, context) {
	const reason = valueRefusal(change, memory, context) ?? (await mergePull(pull, memory.commit, traceOf(traceLines(change, memory)), context));
	const said = reason ? `Not merged by itself: ${reason}.` : `Merged by itself, ${change.places.slice(0, PLACES_MAX).map((p) => `${code(`${p.path}:${p.line}`)} ${code(p.old)} to ${code(p.new)}`).join(', ')}: read at the publisher on ${memory.first} and ${memory.last}, gap ${percent(gapOf(change))}, checks green.`;
	const body = withSection(pull.body, said, memory);
	if (body !== pull.body) await context.github(`/pulls/${pull.number}`, { body }, 'PATCH');
	return reason ? { aside: `#${pull.number} is not merged by itself: ${reason}` } : { said: `merged: #${pull.number} ${change.fact}, ${plural(change.places.length, 'place')}`, isMerged: true };
}
