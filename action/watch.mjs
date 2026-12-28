// Reads the repository: the facts it marks (update.mjs), then the ones known by their name (scan.mjs), told in one shape (finding.mjs).
// The older input "source" still opens one issue per register and change day, whatever the repository holds.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DAYS_DEFAULT, GAP_DEFAULT } from './automerge.mjs';
import { summaryOf as summaryOfFindings } from './finding.mjs';
import { everyIssue, readScanInputs, scan, trackedFiles } from './scan.mjs';
import { mayHoldMarks, update } from './update.mjs';

export const VERSION = '1.0.2';
export const USER_AGENT = `changedon-action/${VERSION}`;
export const SOURCES_MAX = 10;
export const DAYS_MAX = 30;
const API = 'https://changedon.com/api/v1';
const LABEL = 'changedon';
const PAUSE_MS = 1000;

const isTrue = (value) => String(value ?? '').trim().toLowerCase() === 'true';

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
	const days = wholeBetween('days', vars.INPUT_DAYS, [1, DAYS_MAX], 1);
	if (isTrue(vars.INPUT_AUTOMERGE) && !isTrue(vars.INPUT_PULL_REQUEST)) throw new Error('automerge merges the pull requests of the action: it needs "pull-request: true"');
	return {
		sources: [...new Set(sources)],
		days,
		issue: isTrue(vars.INPUT_ISSUE),
		pull: isTrue(vars.INPUT_ISSUE) && isTrue(vars.INPUT_PULL_REQUEST),
		pullAsked: isTrue(vars.INPUT_PULL_REQUEST),
		automerge: isTrue(vars.INPUT_AUTOMERGE),
		automergeDays: wholeBetween('automerge-days', vars.INPUT_AUTOMERGE_DAYS, [1, 30], DAYS_DEFAULT),
		maxGap: wholeBetween('automerge-max-gap', vars.INPUT_AUTOMERGE_MAX_GAP, [0, 100], GAP_DEFAULT),
		token: vars.INPUT_TOKEN ?? '',
		failOnChange: isTrue(vars.INPUT_FAIL_ON_CHANGE),
		repository: vars.GITHUB_REPOSITORY ?? '',
		github: vars.GITHUB_API_URL ?? 'https://api.github.com'
	};
}

/** The first day looked at: `days` days before `now`, in UTC. */
export const since = (days, now = new Date()) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);

/** The days one register changed since a day, newest first, with counts, page and proof. */
export async function changesOf(source, from, { fetch: send = fetch } = {}) {
	const response = await send(`${API}/search_changes?${new URLSearchParams({ source, from })}`, { headers: { accept: 'application/json', 'user-agent': USER_AGENT } });
	const answer = await response.json();
	if (!response.ok || answer.error) throw new Error(`${source}: ${answer.error ?? `HTTP ${response.status}`}`);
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
export async function openIssues(inputs, changes, { fetch: send = fetch } = {}) {
	const listed = await everyIssue((path) => github(inputs, path, { fetch: send }), LABEL);
	const existing = new Set(listed.map((issue) => issue.title));
	const opened = [];
	for (const issue of changes.map(issueOf).filter((i) => !existing.has(i.title))) {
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

/** The facts known by their name; when their lists cannot be read, what was done for the marked ones is still told, and the step fails. */
async function scanOrTell(marked, inputs, vars, options) {
	try {
		return await scan(inputs, vars, options);
	} catch (error) {
		if (!marked.findings.length && !marked.aside.length && !marked.right) throw error;
		marked.errors.push(`models and runtimes not read: ${error.message}`);
		return { findings: [], aside: [], opened: [], filesRead: 0 };
	}
}

/** The marked facts and the named ones, told as one result. */
function together(marked, named, { failOnChange, within }) {
	const findings = [...marked.findings, ...named.findings];
	const aside = [...marked.aside, ...named.aside];
	const errors = marked.errors.map((error) => `\nNot done: ${error}\n`).join('');
	return {
		changed: findings.length > 0,
		changes: findings,
		opened: named.opened,
		pulls: marked.told,
		warnings: marked.aside,
		errors: marked.errors,
		summary: `${findings.length || !marked.errors.length || marked.right || aside.length ? summaryOfFindings({ findings, aside, right: marked.right, filesRead: named.filesRead, within, withheld: marked.withheld }) : ''}${errors}`,
		failed: marked.errors.length > 0 || (failOnChange && findings.length > 0)
	};
}

// A line break in a message would start another workflow command.
const oneLine = (text) => text.replaceAll('%', '%25').replace(/[\r\n]+/g, ' ');

/** One pass, over the repository or over the registers given; returns what the step outputs. */
export async function watch(vars, { fetch: send = fetch, now = new Date(), wait = pause } = {}) {
	const inputs = readInputs(vars);
	if (!inputs.sources.length) {
		const ask = (path, options) => github(inputs, path, { fetch: send, ...options });
		const { ignore, root, within } = readScanInputs(vars);
		const marked = await update(trackedFiles(root, ignore, mayHoldMarks), root, inputs, { fetch: send, now, wait, userAgent: USER_AGENT });
		const named = await scanOrTell(marked, inputs, vars, { fetch: send, github: ask, label: LABEL, now, wait: () => wait(PAUSE_MS), userAgent: USER_AGENT });
		return together(marked, named, { ...inputs, within });
	}
	const from = since(inputs.days, now);
	const changes = [];
	for (const [index, source] of inputs.sources.entries()) {
		if (index) await wait(PAUSE_MS);
		changes.push(...(await changesOf(source, from, { fetch: send })));
	}
	const opened = inputs.issue && changes.length ? await openIssues(inputs, changes, { fetch: send }) : [];
	return { changed: changes.length > 0, changes, opened, summary: summaryOf(inputs, changes, from), failed: inputs.failOnChange && changes.length > 0 };
}

async function main(vars) {
	try {
		const result = await watch(vars);
		if (vars.GITHUB_OUTPUT) fs.appendFileSync(vars.GITHUB_OUTPUT, `changed=${result.changed}\nchanges=${JSON.stringify(result.changes)}\n`);
		if (vars.GITHUB_STEP_SUMMARY) fs.appendFileSync(vars.GITHUB_STEP_SUMMARY, result.summary);
		process.stdout.write(result.summary);
		for (const title of result.opened) console.log(`issue ${title}`);
		for (const said of result.pulls ?? []) console.log(`pull request ${oneLine(said)}`);
		for (const a of result.warnings ?? []) console.log(`::warning::${oneLine(`${a.fact}, ${a.path}:${a.line}: ${a.reason}`)}`);
		for (const error of result.errors ?? []) console.error(`::error::${oneLine(error)}`);
		if (result.failed) process.exitCode = 1;
	} catch (error) {
		console.error(`::error::${error.message}`);
		process.exitCode = 1;
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.env);
