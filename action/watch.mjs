// The GitHub layer: client/src/check reads the repository, update.mjs opens the pull requests, issues.mjs the issues.
// The older input "source" still opens one issue per register and change day, whatever the repository holds.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headOf, skippedCounts, skippedLine, trackedFiles, trackedNames } from '../client/src/check/files.mjs';
import { summaryOf as summaryOfFindings } from '../client/src/check/finding.mjs';
import { mayHoldMarks } from '../client/src/check/marked.mjs';
import { pagesOf, readPages } from '../client/src/check/pages.mjs';
import { readMarked, readNamed, unreadOf, withinOf } from '../client/src/check/repository.mjs';
import { proposeRule } from './agent-rules.mjs';
import { signed } from './attribution.mjs';
import { DAYS_DEFAULT, GAP_DEFAULT } from './automerge.mjs';
import { everyIssue, tellUses } from './issues.mjs';
import { tellPages } from './pages.mjs';
import { dueLine, dueOf, tellReviews } from './reviews.mjs';
import { tellMarked } from './update.mjs';

export const VERSION = '1.0.6';
export const USER_AGENT = `changedon-action/${VERSION}`;
export const SOURCES_MAX = 10;
export const DAYS_MAX = 30;
const API = 'https://changedon.com/api/v1';
const LABEL = 'changedon';
const PAUSE_MS = 1000;
const ANSWER_MAX_MS = 30_000;
const DRY_RUN = 'Dry run: nothing is opened, closed or changed.\n\n';

/** Whether an input is on; a word that is neither true nor false is refused, not read as false. */
function isOn(name, value) {
	const written = String(value ?? '').trim().toLowerCase();
	if (!['', 'true', 'false'].includes(written)) throw new Error(`${name} must be true or false`);
	return written === 'true';
}

/** A whole number between two bounds, or its default when the input is empty. */
function wholeBetween(name, value, [min, max], fallback) {
	const number = Number(String(value ?? '').trim() || fallback);
	if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`);
	return number;
}

/** The inputs of the action, read from the variables of the step; throws on a value the watch cannot use. */
export function readInputs(vars) {
	const sources = String(vars.INPUT_SOURCE ?? '').split(/[\s,]+/).filter(Boolean);
	if (sources.length > SOURCES_MAX) throw new Error(`${sources.length} sources: ${SOURCES_MAX} at most in one step`);
	const pages = pagesOf(vars.INPUT_URL);
	if (pages.length && sources.length) throw new Error('url reads the pages of your repository: give it in a step without a source');
	const days = wholeBetween('days', vars.INPUT_DAYS, [1, DAYS_MAX], 1);
	// Left out, the input is "auto"; an empty one, such as a variable that is not set, stays off.
	const isPullAuto = String(vars.INPUT_PULL_REQUEST ?? '').trim().toLowerCase() === 'auto';
	const pullAsked = !isPullAuto && isOn('pull-request', vars.INPUT_PULL_REQUEST);
	const automerge = isOn('automerge', vars.INPUT_AUTOMERGE);
	if (automerge && !pullAsked) throw new Error('automerge merges the pull requests of the action: it needs "pull-request: true"');
	if (isOn('agent-rules', vars.INPUT_AGENT_RULES) && !pullAsked) throw new Error('agent-rules opens a pull request: it needs "pull-request: true"');
	const dryRun = isOn('dry-run', vars.INPUT_DRY_RUN);
	const issue = isOn('issue', vars.INPUT_ISSUE) && !dryRun;
	return {
		sources: [...new Set(sources)],
		pages,
		days,
		within: withinOf(vars.INPUT_WITHIN),
		ignore: String(vars.INPUT_IGNORE ?? '').split(/[\n,]+/).map((p) => p.trim()).filter(Boolean),
		root: vars.GITHUB_WORKSPACE || process.cwd(),
		dryRun,
		issue,
		pull: issue && (pullAsked || isPullAuto),
		pullAsked,
		automerge,
		automergeDays: wholeBetween('automerge-days', vars.INPUT_AUTOMERGE_DAYS, [1, 30], DAYS_DEFAULT),
		maxGap: wholeBetween('automerge-max-gap', vars.INPUT_AUTOMERGE_MAX_GAP, [0, 100], GAP_DEFAULT),
		agentRules: isOn('agent-rules', vars.INPUT_AGENT_RULES) && issue && pullAsked,
		attribution: isOn('attribution', vars.INPUT_ATTRIBUTION),
		token: vars.INPUT_TOKEN ?? '',
		failOnChange: isOn('fail-on-change', vars.INPUT_FAIL_ON_CHANGE),
		failOnError: isOn('fail-on-error', vars.INPUT_FAIL_ON_ERROR),
		repository: vars.GITHUB_REPOSITORY ?? '',
		github: vars.GITHUB_API_URL ?? 'https://api.github.com'
	};
}

/** The first day looked at: `days` days before `now`, in UTC. */
export const since = (days, now = new Date()) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);

/** The days one register changed since a day, newest first, with counts, page and proof. */
export async function changesOf(source, from, { fetch: send = fetch } = {}) {
	const response = await send(`${API}/search_changes?${new URLSearchParams({ source, from })}`, { headers: { accept: 'application/json', 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(ANSWER_MAX_MS) });
	const answer = await response.json().catch(() => ({}));
	if (!response.ok || answer.error || !answer.result) throw new Error(`${source}: ${answer.error ?? `HTTP ${response.status}`}`);
	return (answer.result.registers ?? []).map(({ name, publisher, date, added, modified, removed, page, proof }) => ({ source, name, publisher, date, added, modified, removed, page, proof: proof?.page ?? null }));
}

const count = (n, word) => (n === null || n === undefined ? null : `${n} ${word}`);

/** The counts of a change day in words; a register read as a whole has none. */
export const countsOf = ({ added, modified, removed }) => [count(added, 'added'), count(modified, 'modified'), count(removed, 'removed')].filter(Boolean).join(', ') || 'content changed';

/** The issue that tells one change day. */
export function issueOf(change) {
	const lines = [`**${change.name}** (${change.publisher}) changed on ${change.date}: ${countsOf(change)}.`, '', `Changed rows: ${change.page}`];
	if (change.proof) lines.push(`Proof of the version kept: ${change.proof}`);
	lines.push('', `Source: ChangedOn, https://changedon.com/${change.source}/`);
	return { title: `${change.source} changed on ${change.date}`, body: lines.join('\n'), labels: [LABEL] };
}

async function github(inputs, path, { fetch: send = fetch, ...options } = {}) {
	const headers = { accept: 'application/vnd.github+json', authorization: `Bearer ${inputs.token}`, 'user-agent': USER_AGENT, 'content-type': 'application/json' };
	const response = await send(`${inputs.github}/repos/${inputs.repository}${path}`, { ...options, headers });
	if (!response.ok) throw new Error(`GitHub answered ${response.status} on ${path.split('?')[0]}: the job needs "permissions: issues: write"`);
	return response.json();
}

/** Opens the issues that do not exist yet; returns the titles opened. */
export async function openIssues(inputs, changes, { fetch: send = fetch, wait = pause } = {}) {
	const listed = await everyIssue((path) => github(inputs, path, { fetch: send }), LABEL);
	const existing = new Set(listed.map((issue) => issue.title));
	const opened = [];
	for (const issue of changes.map((change) => signed(issueOf(change), inputs)).filter((i) => !existing.has(i.title))) {
		if (opened.length) await wait(PAUSE_MS);
		await github(inputs, '/issues', { fetch: send, method: 'POST', body: JSON.stringify(issue) });
		opened.push(`opened: ${issue.title}`);
	}
	return opened;
}

/** The job summary: one line per change day, or the registers that did not change. */
export function summaryOf(inputs, changes, from) {
	if (!changes.length) return `No change since ${from} in ${inputs.sources.join(', ')}.\n`;
	return `${changes.map((c) => `- [${c.name}](${c.page}), ${c.date}: ${countsOf(c)}`).join('\n')}\n`;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** The tracked files, or what to put in the workflow to have some. */
function filesOf(root, ignore, isWanted, skipped) {
	try {
		return trackedFiles(root, ignore, isWanted, skipped);
	} catch {
		throw new Error('no repository to read: put "uses: actions/checkout" before this step, or give a source');
	}
}

/** Opens the issues of the facts known by their name; with nothing near, a token that cannot read the issues is no failure. */
async function openNamed({ findings, far, unused }, files, inputs, vars, { github: ask, today, wait }) {
	if (!inputs.issue || !unused) return [];
	const context = { server: vars.GITHUB_SERVER_URL ?? 'https://github.com', repository: inputs.repository, sha: vars.GITHUB_SHA ?? '', attribution: inputs.attribution };
	const seen = { unused, files: new Map(files.map((file) => [file.path, file])), tracked: new Set(trackedNames(inputs.root)), head: headOf(inputs.root) };
	const tell = () => tellUses([...findings, ...far.map((finding) => ({ ...finding, far: true }))], seen, today, context, { github: ask, label: LABEL, wait });
	return findings.length ? tell() : tell().catch(() => []);
}

/** The marked values of the pages given in "url", and their issues; a page or an answer that could not be read is `unread`, never a finding. */
async function watchPages(inputs, reader, { fetch: send, userAgent, github: ask, today, wait }) {
	if (!inputs.pages.length) return { findings: [], aside: [], right: 0, unread: [], opened: [], errors: [] };
	const read = await readPages(inputs.pages, reader, { fetch: send, userAgent });
	const errors = [];
	const opened = inputs.issue ? await tellPages(read.findings, today, inputs, { github: ask, label: LABEL, wait }).catch((error) => (errors.push(error.message), [])) : [];
	return { ...read, opened, errors };
}

const linesOf = (word, errors) => errors.map((error) => `\n${word}: ${error}\n`).join('');

/** One pass over the repository. What changedon.com did not answer is `unread`: told, and no failure unless asked. */
async function watchRepository(inputs, vars, { fetch: send, now, wait }) {
	const { root, ignore, within } = inputs;
	const options = { fetch: send, now, userAgent: USER_AGENT };
	const skipped = new Map();
	const files = filesOf(root, ignore, undefined, skipped);
	const markable = filesOf(root, ignore, mayHoldMarks, skipped);
	const read = await readMarked(markable, options);
	const marked = await tellMarked(read, markable, root, inputs, { ...options, wait });
	const errors = [...marked.errors];
	const unread = read.unread ? [unreadOf(read)] : [];
	const named = await readNamed(files, within, options).catch((error) => {
		unread.push(`models and versions not read: ${error.message}`);
		return { findings: [], far: [], aside: [], unread: [] };
	});
	unread.push(...named.unread);
	const ask = (path, request) => github(inputs, path, { fetch: send, ...request });
	const today = now.toISOString().slice(0, 10);
	const pages = await watchPages(inputs, read.reader, { fetch: send, userAgent: USER_AGENT, github: ask, today, wait: () => wait(PAUSE_MS) });
	errors.push(...pages.errors);
	unread.push(...pages.unread);
	const due = dueOf(read.reviews, today);
	const openedDue = inputs.issue ? await tellReviews(due, today, inputs, { github: ask, label: LABEL, wait: () => wait(PAUSE_MS) }).catch((error) => (errors.push(error.message), [])) : [];
	const openedNamed = await openNamed(named, files, inputs, vars, { github: ask, today, wait: () => wait(PAUSE_MS) }).catch((error) => {
		errors.push(error.message);
		return [];
	});
	const rule = inputs.agentRules ? await proposeRule(inputs, { github: ask }).catch((error) => (errors.push(`agent-rules: ${error.message}`), null)) : null;
	const opened = [...pages.opened, ...openedDue, ...openedNamed];
	const right = marked.right + pages.right;
	const findings = [...marked.findings, ...pages.findings, ...named.findings];
	const aside = [...marked.aside, ...pages.aside, ...named.aside];
	const hasSummary = findings.length || aside.length || right || !(errors.length || unread.length);
	const summary = hasSummary ? summaryOfFindings({ findings, aside, right, filesRead: files.length, within, withheld: inputs.dryRun ? 0 : marked.withheld, isPartial: unread.length > 0 }) : '';
	const notRead = skippedLine(skippedCounts(skipped));
	return {
		changed: findings.length > 0,
		changes: findings,
		opened,
		pulls: rule ? [...marked.told, rule] : marked.told,
		warnings: [...marked.aside, ...pages.aside],
		unread,
		errors,
		due,
		summary: `${inputs.dryRun ? DRY_RUN : ''}${summary}${notRead && `\n${notRead}\n`}${linesOf('Due', due.map(dueLine))}${linesOf('Not read', unread)}${linesOf('Not done', errors)}`,
		failed: errors.length > 0 || (inputs.failOnError && unread.length > 0) || (inputs.failOnChange && findings.length > 0)
	};
}

/** The registers given in "source"; one that cannot be read does not hide the others. */
async function watchSources(inputs, { fetch: send, now, wait }) {
	const from = since(inputs.days, now);
	const changes = [];
	const unread = [];
	for (const [index, source] of inputs.sources.entries()) {
		if (index) await wait(PAUSE_MS);
		changes.push(...(await changesOf(source, from, { fetch: send }).catch((error) => (unread.push(error.message), []))));
	}
	const opened = inputs.issue && changes.length ? await openIssues(inputs, changes, { fetch: send, wait }) : [];
	const summary = changes.length || !unread.length ? summaryOf(inputs, changes, from) : '';
	return { changed: changes.length > 0, changes, opened, unread, summary: `${inputs.dryRun ? DRY_RUN : ''}${summary}${linesOf('Not read', unread)}`, failed: (inputs.failOnChange && changes.length > 0) || (inputs.failOnError && unread.length > 0) };
}

/** One pass, over the repository or over the registers given; returns what the step outputs. */
export async function watch(vars, { fetch: send = fetch, now = new Date(), wait = pause } = {}) {
	const inputs = readInputs(vars);
	return inputs.sources.length ? watchSources(inputs, { fetch: send, now, wait }) : watchRepository(inputs, vars, { fetch: send, now, wait });
}

// A line break in a message would start another workflow command.
const oneLine = (text) => text.replaceAll('%', '%25').replace(/[\r\n]+/g, ' ');

async function main(vars) {
	try {
		const result = await watch(vars);
		if (vars.GITHUB_OUTPUT) fs.appendFileSync(vars.GITHUB_OUTPUT, `changed=${result.changed}\nchanges=${JSON.stringify(result.changes)}\n`);
		if (vars.GITHUB_STEP_SUMMARY) fs.appendFileSync(vars.GITHUB_STEP_SUMMARY, result.summary);
		process.stdout.write(result.summary);
		for (const title of result.opened) console.log(`issue ${title}`);
		for (const said of result.pulls ?? []) console.log(`pull request ${oneLine(said)}`);
		for (const a of result.warnings ?? []) console.log(`::warning::${oneLine(`${a.fact}, ${a.path}:${a.line}: ${a.reason}`)}`);
		for (const error of result.unread) console.log(`::warning::${oneLine(error)}`);
		for (const error of result.errors ?? []) console.error(`::error::${oneLine(error)}`);
		if (result.failed) process.exitCode = 1;
	} catch (error) {
		console.error(`::error::${oneLine(error.message)}`);
		process.exitCode = 1;
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.env);
