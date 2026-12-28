// Reads the tracked files of the repository and tells, one issue each, which AI models and runtimes it uses have an end date.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { modelDates, rangeDates, runtimeDates } from './calendar.mjs';
import { frameworksIn } from './frameworks.mjs';
import { imagesIn } from './images.mjs';
import { movesInWords, priceRises } from './prices.mjs';
import { isRead, modelsIn, runtimesIn } from './references.mjs';

export const WITHIN_MAX = 730;
const BYTES_MAX = 1_000_000;
const PLACES_MAX = 20;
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

const VERBS = { model: ['is retired', 'was retired'], runtime: ['reaches its end of life', 'reached its end of life'], deprecation: ['is deprecated by AWS', 'was deprecated by AWS'] };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const when = (days) => (days > 0 ? `${plural(days, 'day')} left` : days === 0 ? 'today' : `${plural(-days, 'day')} ago`);
const riseOf = (item) => `since ${item.date}: ${movesInWords(item.moves)}`;
const titleOf = (item) => (item.kind === 'price' ? `${item.name} costs more ${riseOf(item)}` : `${item.name} ${VERBS[item.kind][item.days < 0 ? 1 : 0]} on ${item.date}`);
const markOf = (key) => `<!-- changedon:${key} -->`;

/** The issue of one dated element: the places in the code, the day, the days left, the replacement, the proof. */
export function issueOfUse(item, today, { server, repository, sha }) {
	const link = ({ path: file, line }) => (sha ? `- [${file}:${line}](${server}/${repository}/blob/${sha}/${encodeURI(file)}#L${line})` : `- ${file}:${line}`);
	const told = item.kind === 'price' ? `**${item.name}** costs more on ${item.where} ${riseOf(item)}.` : `**${item.name}** ${VERBS[item.kind][item.days < 0 ? 1 : 0]} on ${item.date}${item.where ? `, on ${item.where}` : ''} (${when(item.days)}, counted on ${today}).`;
	const lines = [told, '', 'Used in:', ...item.places.slice(0, PLACES_MAX).map(link)];
	if (item.places.length > PLACES_MAX) lines.push(`- and ${plural(item.places.length - PLACES_MAX, 'more place')}`);
	lines.push('');
	if (item.replacement) lines.push(`Replacement named by the publisher: ${item.replacement}`);
	lines.push(`${item.kind === 'price' ? 'Price' : 'Date'} read on: ${item.page}`);
	if (item.proof) lines.push(`Proof of the version read: ${item.proof}`);
	lines.push('', markOf(item.key));
	return { title: titleOf(item), body: lines.join('\n') };
}

async function everyIssue(github, label) {
	const issues = [];
	for (let page = 1; ; page += 1) {
		const listed = await github(`/issues?state=all&labels=${label}&per_page=100&page=${page}`);
		issues.push(...listed);
		if (listed.length < 100) return issues;
	}
}

/** Opens the issue of each element once. When the publisher moved the day, the open issue is corrected; a closed one stays closed. */
export async function tellUses(items, today, context, { github, label, wait }) {
	if (!items.length) return [];
	const existing = await everyIssue(github, label);
	const told = [];
	for (const item of items) {
		const issue = issueOfUse(item, today, context);
		const known = existing.find((e) => e.body?.includes(markOf(item.key)));
		const moved = known && known.state === 'open' && item.kind !== 'price' && !known.title.endsWith(` on ${item.date}`);
		if (known && !moved) continue;
		if (told.length) await wait();
		if (moved) {
			const before = known.title.slice(-10);
			await github(`/issues/${known.number}`, { method: 'PATCH', body: JSON.stringify(issue) });
			await github(`/issues/${known.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `The day moved from ${before} to ${item.date}.` }) });
		} else {
			await github('/issues', { method: 'POST', body: JSON.stringify({ ...issue, labels: [label] }) });
		}
		told.push(`${moved ? 'moved' : 'opened'}: ${issue.title}`);
	}
	return told;
}

const cell = (text) => String(text).replaceAll('|', '\\|');

/** The job summary: a table of what has a date, or one line that says nothing has; then what was left aside. */
export function summaryOfUses({ items, aside, filesRead, within }) {
	const lines = [];
	if (items.length) {
		lines.push('| Date | Days | Used here | Where | Replacement |', '| --- | --- | --- | --- | --- |');
		for (const i of items) lines.push(`| ${i.date} | ${i.days} | [${cell(i.name)}](${i.page})${i.moves ? `, costs more: ${cell(movesInWords(i.moves))}` : ''} | ${cell(i.places.slice(0, 3).map((p) => `${p.path}:${p.line}`).join(', '))}${i.places.length > 3 ? `, ${i.places.length - 3} more` : ''} | ${cell(i.replacement ?? '')} |`);
	} else {
		lines.push(`Nothing to report: in ${plural(filesRead, 'file')} read, no model, runtime, system, database or framework found with an end date in the next ${plural(within, 'day')}.`);
	}
	if (aside.length) {
		lines.push('', `Left aside, no issue opened (${aside.length}):`, '');
		for (const a of aside.slice(0, PLACES_MAX)) lines.push(`- ${a.id}, ${a.path}:${a.line}: ${a.reason}`);
		if (aside.length > PLACES_MAX) lines.push(`- and ${aside.length - PLACES_MAX} more`);
	}
	return `${lines.join('\n')}\n`;
}

/** One pass over the repository; returns what the step outputs. */
export async function scan(inputs, vars, { fetch: send, github, label, now, wait, userAgent }) {
	const { within, ignore, root } = readScanInputs(vars);
	const today = now.toISOString().slice(0, 10);
	const files = trackedFiles(root, ignore);
	const { found, aside } = await datedUses(files, today, { fetch: send, userAgent });
	const items = found.filter((i) => i.days <= within);
	const near = aside.filter((a) => daysTo(a.date, today) <= within);
	const context = { server: vars.GITHUB_SERVER_URL ?? 'https://github.com', repository: inputs.repository, sha: vars.GITHUB_SHA ?? '' };
	const told = inputs.issue ? await tellUses(items, today, context, { github, label, wait }) : [];
	const changes = items.map(({ kind, name, date, days, moves, replacement, page, proof, places }) => ({ kind, name, date, days, ...(moves && { moves }), replacement, page, proof, places }));
	return { changed: items.length > 0, changes, opened: told, summary: summaryOfUses({ items, aside: near, filesRead: files.length, within }), failed: inputs.failOnChange && items.length > 0 };
}
