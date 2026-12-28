// Reads the tracked files of the repository and tells, one issue each, which AI models and runtimes it uses have an end date.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { modelDates, rangeDates, runtimeDates } from './calendar.mjs';
import { code, ISSUE, told } from './finding.mjs';
import { frameworksIn } from './frameworks.mjs';
import { imagesIn } from './images.mjs';
import { whenOf } from './period.mjs';
import { priceRises, sidesOf } from './prices.mjs';
import { isRead, modelsIn, runtimesIn } from './references.mjs';

export const WITHIN_MAX = 730;
const BYTES_MAX = 1_000_000;
const DAY_MS = 86_400_000;

/** The inputs of the scan, on top of those both modes share. */
export function readScanInputs(vars) {
	const within = Number(vars.INPUT_WITHIN || 180);
	if (!Number.isInteger(within) || within < 0 || within > WITHIN_MAX) throw new Error(`within must be a whole number from 0 to ${WITHIN_MAX}`);
	return {
		within,
		ignore: String(vars.INPUT_IGNORE ?? '').split(/[\n,]+/).map((p) => p.trim()).filter(Boolean),
		root: vars.GITHUB_WORKSPACE || process.cwd()
	};
}

/** A test for one ignored path: a folder, a file, or a pattern with * and **. */
export function ignored(pattern) {
	const clean = pattern.replace(/^\.?\//, '').replace(/\/$/, '');
	const source = clean.split(/(\*\*\/|\*\*|\*)/).map((part) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' })[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('');
	const expression = new RegExp(`^${source}(/.*)?$`);
	return (file) => expression.test(file);
}

/** The tracked files the scan reads, with their text. */
export function trackedFiles(root, ignore = [], isWanted = isRead) {
	let listed;
	try {
		listed = execFileSync('git', ['-c', `safe.directory=${root}`, 'ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
	} catch {
		throw new Error('no repository to read: put "uses: actions/checkout" before this step, or give a source');
	}
	const skipped = ignore.map(ignored);
	const files = [];
	for (const name of listed.split('\0').filter((n) => n && isWanted(n) && !skipped.some((skip) => skip(n)))) {
		const full = path.join(root, name);
		const stat = fs.lstatSync(full, { throwIfNoEntry: false });
		if (stat?.isFile() && stat.size <= BYTES_MAX) files.push({ path: name, text: fs.readFileSync(full, 'utf8') });
	}
	return files;
}

const daysTo = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);

/** What the files use that has a date, soonest first, and what was left aside with the reason. */
export async function datedUses(files, today, options) {
	const models = await modelDates(today, options);
	const prices = await priceRises(today, options);
	const uses = [];
	const aside = [];
	const runtimes = [];
	const ranges = [];
	for (const { path: file, text } of files) {
		const read = modelsIn(file, text, models);
		uses.push(...read.used.map(({ element, line }) => ({ element, path: file, line })));
		uses.push(...modelsIn(file, text, prices).used.map(({ element, line }) => ({ element, path: file, line })));
		aside.push(...read.aside.map(({ id, element, reason, line }) => ({ id, date: element.date, path: file, line, reason })));
		runtimes.push(...runtimesIn(file, text));
		ranges.push(...imagesIn(file, text), ...frameworksIn(file, text));
	}
	for (const product of new Set(runtimes.map((r) => r.product))) {
		const dates = await runtimeDates(product, options);
		for (const { cycle, path: file, line } of runtimes.filter((r) => r.product === product)) {
			if (dates.has(cycle)) uses.push({ element: dates.get(cycle), path: file, line });
		}
	}
	for (const product of new Set(ranges.map((r) => r.product))) {
		const elementOf = await rangeDates(product, options);
		for (const { range, path: file, line } of ranges.filter((r) => r.product === product)) {
			const element = elementOf(range, today);
			if (element) uses.push({ element, path: file, line });
		}
	}
	const found = new Map();
	for (const { element, path: file, line } of uses) {
		if (!found.has(element.key)) found.set(element.key, { ...element, days: daysTo(element.date, today), places: [] });
		found.get(element.key).places.push({ path: file, line });
	}
	return { found: [...found.values()].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key)), aside };
}

const markOf = (fact) => `<!-- changedon:${fact} -->`;
const whenMark = (finding) => `<!-- ends ${whenOf(finding)} -->`;
/** When an issue says the end is: read in its mark, or in the title of the older ones; null when it was rewritten. */
const toldWhen = ({ title, body }) => /<!-- ends ((?:on|in) [^>]+) -->/.exec(body ?? '')?.[1] ?? / ((?:on|in) \d{4}-\d{2}-\d{2})$/.exec(title)?.[1] ?? null;

/** The finding of one use: what the code names ends that day, or costs more since. Someone has to choose. */
function findingOf({ key, name, publisher, date, period, days, moves, replacement, page, proof, places }) {
	const change = moves ? { ends: false, old: sidesOf(moves, 'before'), new: sidesOf(moves, 'after') } : { ends: true, old: name, new: replacement };
	return { fact: key, name, publisher, ...change, from: date, ...(period && { ...period, until: date }), announced: days > 0, days, page, proof, gesture: ISSUE, places };
}

/** The issue of a finding, with links to the lines and the mark that recognises it on the next run. */
export function issueOf(finding, today, { server, repository, sha }) {
	const address = (file) => file.split('/').map((part) => encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)).join('/');
	const link = ({ path: file, line }) => (sha ? `[${code(`${file}:${line}`)}](${server}/${repository}/blob/${sha}/${address(file)}#L${line})` : code(`${file}:${line}`));
	return told(finding, today, { link, after: ['', markOf(finding.fact), ...(finding.ends ? [whenMark(finding)] : [])] });
}

/** Every issue of a label, open or closed. */
export async function everyIssue(github, label) {
	const issues = [];
	for (let page = 1; ; page += 1) {
		const listed = await github(`/issues?state=all&labels=${label}&per_page=100&page=${page}`);
		issues.push(...listed);
		if (listed.length < 100) return issues;
	}
}

/** Tells the new day in an open issue: its title, its first line and its mark change, whatever else was written there stays. */
async function moveIssue(known, finding, issue, github) {
	const before = toldWhen(known);
	const now = whenOf(finding);
	const [first] = issue.body.split('\n');
	const lines = known.body.split('\n').map((line) => (line === `<!-- ends ${before} -->` ? whenMark(finding) : line.startsWith('**') && line.includes(before) ? first : line));
	const body = lines.includes(whenMark(finding)) ? lines : [...lines, whenMark(finding)];
	await github(`/issues/${known.number}`, { method: 'PATCH', body: JSON.stringify({ title: known.title.replace(before, now), body: body.join('\n') }) });
	await github(`/issues/${known.number}/comments`, { method: 'POST', body: JSON.stringify({ body: finding.precision ? `The publisher gives no day: ${before.slice(3)} becomes ${now.slice(3)}.` : `The day moved from ${before.slice(3)} to ${now.slice(3)}.` }) });
}

/**
 * Opens the issue of each finding once. When the publisher moved the day, the open issue is corrected; a closed one stays closed.
 * A `far` finding opens nothing: it only corrects the issue opened when its day was closer.
 */
export async function tellUses(findings, today, context, { github, label, wait }) {
	if (!findings.length) return [];
	const existing = await everyIssue(github, label);
	const done = [];
	for (const { far, ...finding } of findings) {
		const issue = issueOf(finding, today, context);
		const known = existing.find((e) => e.body?.includes(markOf(finding.fact)));
		const before = known && toldWhen(known);
		const moved = known?.state === 'open' && finding.ends && before && before !== whenOf(finding);
		if (known ? !moved : far) continue;
		if (done.length) await wait();
		if (moved) await moveIssue(known, finding, issue, github);
		else await github('/issues', { method: 'POST', body: JSON.stringify({ ...issue, labels: [label] }) });
		done.push(`${moved ? 'moved' : 'opened'}: ${issue.title}`);
	}
	return done;
}

/** One pass over the repository: the findings, what is left as it is with the reason, and the issues opened. */
export async function scan(inputs, vars, { fetch: send, github, label, now, wait, userAgent }) {
	const { within, ignore, root } = readScanInputs(vars);
	const today = now.toISOString().slice(0, 10);
	const files = trackedFiles(root, ignore);
	const { found, aside } = await datedUses(files, today, { fetch: send, userAgent });
	const findings = found.filter((i) => i.days <= within).map(findingOf);
	const far = found.filter((i) => i.days > within).map((i) => ({ ...findingOf(i), far: true }));
	const near = aside.filter((a) => daysTo(a.date, today) <= within).map(({ id, path: file, line, reason }) => ({ fact: id, path: file, line, reason }));
	const context = { server: vars.GITHUB_SERVER_URL ?? 'https://github.com', repository: inputs.repository, sha: vars.GITHUB_SHA ?? '' };
	const tell = () => tellUses([...findings, ...far], today, context, { github, label, wait });
	// With nothing near, a token that cannot read the issues is no failure.
	const opened = inputs.issue ? await (findings.length ? tell() : tell().catch(() => [])) : [];
	return { findings, aside: near, opened, filesRead: files.length };
}
