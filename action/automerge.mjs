// Lets the pull request of a marked value or list merge by itself when four conditions hold: the source is read at its publisher,
// the value was read the same on several days, the gap with the old one is small, and the checks of the repository are green.
// The condition that fails is told in the pull request, which then stays one to read.
import { plural } from './finding.mjs';

export const DAYS_DEFAULT = 2;
export const GAP_DEFAULT = 20;
/** The share of its lines a list may lose. */
const LOSS_MAX = 0.25;
const DAY_MS = 86_400_000;
const STATE_TRIES = 4;
const STATE_PAUSE_MS = 3000;
const SIGNED = 'Merged by the changedon action';

const MARKER = /<!-- first read (\d{4}-\d{2}-\d{2}), commit (\w+) -->/;
const SECTION = /\n*<!-- automerge -->[\s\S]*$/;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const percent = (share) => `${Number((share * 100).toFixed(1))} %`;

/** What the pull request remembers: the day its value was first read, and the commit the action wrote. */
export function memoryOf(body) {
	const [, first, commit] = MARKER.exec(body ?? '') ?? [];
	return first ? { first, commit } : null;
}

/** The text of a pull request with its last section replaced. */
export const withSection = (body, said, { first, commit }) => `${(body ?? '').replace(SECTION, '')}\n\n<!-- automerge -->\n${said}\n\n<!-- first read ${first}, commit ${commit} -->`;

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
export function waitOf(first, lastRead, days) {
	const kept = daysBetween(first, lastRead) + 1;
	return kept >= days ? null : `the same value must be read at the publisher ${days} days in a row; first read on ${first}, last on ${lastRead}`;
}

const GREEN = new Set(['SUCCESS']);
const SILENT = new Set(['SKIPPED', 'NEUTRAL']);
const RUNNING = new Set(['PENDING', 'EXPECTED']);

/** The checks of a commit, sorted: { green, running, failed } hold names. */
export function checksOf(nodes) {
	const sorted = { green: [], running: [], failed: [] };
	for (const node of nodes) {
		const name = node.name ?? node.context;
		const state = node.context === undefined ? (node.status === 'COMPLETED' ? node.conclusion : 'PENDING') : node.state;
		if (SILENT.has(state)) continue;
		sorted[GREEN.has(state) ? 'green' : RUNNING.has(state) ? 'running' : 'failed'].push(name);
	}
	return sorted;
}

/** What to do with checks: { refuse }, { merge }, { arm } when GitHub can wait for them, { wait }. */
export function checksCall({ checks, required, state, canArm, review }) {
	const missing = required.filter((name) => !checks.green.includes(name));
	if (checks.failed.length) return { refuse: `a check is not green: ${checks.failed.join(', ')}` };
	if (review === 'CHANGES_REQUESTED') return { refuse: 'a review asks for changes' };
	if (!required.length && !checks.green.length && !checks.running.length) return { refuse: 'no check ran on it, and a repository without a check never merges by itself. Workflows do not start on a pull request opened with the default token: give "token" a token of your own' };
	const isReady = !checks.running.length && !missing.length && checks.green.length > 0;
	if (isReady && review !== 'REVIEW_REQUIRED' && ['CLEAN', 'HAS_HOOKS'].includes(state)) return { merge: true };
	const awaited = [...new Set([...missing, ...checks.running])];
	const on = awaited.length ? `the checks: ${awaited.join(', ')}` : review === 'REVIEW_REQUIRED' ? 'a review' : `GitHub, which says ${String(state).toLowerCase()}`;
	return required.length && canArm ? { arm: true, wait: on } : { wait: on };
}

const STATE = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) {
	autoMergeAllowed squashMergeAllowed mergeCommitAllowed
	pullRequest(number: $number) { id headRefOid isDraft mergeStateStatus reviewDecision autoMergeRequest { commitBody }
		commits(last: 1) { totalCount nodes { commit { oid statusCheckRollup { contexts(first: 100) { totalCount nodes {
			... on CheckRun { name status conclusion } ... on StatusContext { context state } } } } } } } } } }`;
const ARM = 'mutation($input: EnablePullRequestAutoMergeInput!) { enablePullRequestAutoMerge(input: $input) { clientMutationId } }';
const DISARM = 'mutation($id: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $id }) { clientMutationId } }';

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

/** The trace a merge leaves in the history: the old, the new, the readings and the proof. */
export function traceOf(change, { first, lastRead, gap }) {
	const lines = change.places.map((p) => `${p.path}:${p.line}: ${p.old} to ${p.new}`);
	return [...lines, '', `${change.name}${change.from ? `, since ${change.from}` : ''}`, `Read at ${change.publisher} on ${first} and ${lastRead}: ${change.page}`, ...(change.proof ? [`Proof: ${change.proof}`] : []), `Gap: ${percent(gap)}`, `${SIGNED}.`].join('\n');
}

export const isArmedByUs = (request) => Boolean((request?.commitBody ?? request?.commit_message)?.includes(SIGNED));
export const disarm = (id, github) => github('/graphql', { query: DISARM, variables: { id } });

/** One pass over an open pull request; returns { said } for a merge, { aside } for what stands in the way, and what the pull request must show. */
async function decide(pull, change, memory, context) {
	const { github, inputs, origin, base, today, title } = context;
	const refusal = gapRefusal(change, inputs.maxGap) ?? sourceRefusal(origin, today) ?? waitOf(memory.first, origin.lastRead, inputs.automergeDays);
	const state = await stateOf(pull.number, context);
	const isArmed = isArmedByUs(state.autoMergeRequest);
	const refuse = async (reason) => {
		if (isArmed) await disarm(state.id, github);
		return { reason };
	};
	if (refusal) return refuse(refusal);
	const [{ commit }] = state.commits.nodes;
	if (state.headRefOid !== memory.commit || commit.oid !== memory.commit || state.commits.totalCount !== 1) return refuse('it holds other commits than the one of the action');
	if (state.isDraft) return refuse('it is a draft');
	const contexts = commit.statusCheckRollup?.contexts ?? { nodes: [], totalCount: 0 };
	if (contexts.totalCount > contexts.nodes.length) return refuse('it has more checks than are read');
	const required = await requiredOn(base, github);
	const call = checksCall({ checks: checksOf(contexts.nodes), required, state: state.mergeStateStatus, canArm: state.repository.autoMergeAllowed, review: state.reviewDecision });
	if (call.refuse) return refuse(call.refuse);
	const method = state.repository.squashMergeAllowed ? 'squash' : state.repository.mergeCommitAllowed ? 'merge' : 'rebase';
	const trace = traceOf(change, { first: memory.first, lastRead: origin.lastRead, gap: gapOf(change) });
	const headline = `${title} (#${pull.number})`;
	if (call.merge) {
		await github(`/pulls/${pull.number}/merge`, { sha: memory.commit, merge_method: method, ...(method === 'rebase' ? {} : { commit_title: headline, commit_message: trace }) }, 'PUT');
		return { merged: true };
	}
	if (!call.arm) return { reason: `it waits for ${call.wait}; the next run looks again` };
	if (!isArmed) await github('/graphql', { query: ARM, variables: { input: { pullRequestId: state.id, expectedHeadOid: memory.commit, mergeMethod: method.toUpperCase(), ...(method === 'rebase' ? {} : { commitHeadline: headline, commitBody: trace }) } } });
	return { armed: `GitHub merges it after ${call.wait}` };
}

/** Merges an open pull request, lets GitHub do it, or writes in it what stands in the way. */
export async function automerge(pull, change, memory, context) {
	const { github } = context;
	const { first } = memory;
	const done = await decide(pull, change, memory, context);
	const text = done.merged ? `Merged by itself: read at the publisher on ${first} and ${context.origin.lastRead}, gap ${percent(gapOf(change))}, checks green.` : done.armed ? `${done.armed}.` : `Not merged by itself: ${done.reason}.`;
	const body = withSection(pull.body, text, memory);
	if (body !== pull.body) await github(`/pulls/${pull.number}`, { body }, 'PATCH');
	if (done.merged) return { said: `merged: #${pull.number} ${change.fact}, ${plural(change.places.length, 'place')}` };
	return done.armed ? { said: `set to merge: #${pull.number}, ${done.armed}` } : { aside: `#${pull.number} is not merged by itself: ${done.reason}` };
}
