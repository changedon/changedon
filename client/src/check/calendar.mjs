// Reads on changedon.com the dates of AI models and runtimes. A request names a public list, never something found in the repository.
import { dateOf } from './period.mjs';
import { endOf } from './versions.mjs';

const API = 'https://changedon.com/api/v1';
const OPENAI = 'ia-retraits-modeles-openai';
const CLAUDE = 'ia-retraits-modeles-claude';
const GOOGLE = 'ia-google-cloud-retraits';
/** Where OpenAI itself writes the days to come of its models. */
const OPENAI_OWN = 'ia-openai-specification-api';
const HOSTS = { [OPENAI]: 'openai', [CLAUDE]: 'claude', [GOOGLE]: 'google-cloud' };
const PUBLISHERS = { openai: 'OpenAI, read on endoflife.date', claude: 'Anthropic, read on endoflife.date', 'google-cloud': 'Google Cloud' };
const LONGEST_WAIT_S = 60;
const TRIES_MAX = 6;
const ANSWER_MAX_MS = 30_000;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One answer of the API. Too many calls at once from an address range is waited out; the hourly limit is not. */
export async function ask(path, params, { fetch: send, userAgent, wait = pause }) {
	for (let tries = 1; ; tries += 1) {
		const response = await send(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { accept: 'application/json', 'user-agent': userAgent }, signal: AbortSignal.timeout(ANSWER_MAX_MS) });
		const answer = await response.json().catch(() => ({}));
		if (response.ok && !answer.error && answer.result) return answer.result;
		const seconds = Number(/(?:retry|again) in (\d+) seconds?/i.exec(answer.error ?? '')?.[1] ?? Infinity);
		if (response.status !== 429 || seconds > LONGEST_WAIT_S || tries === TRIES_MAX) throw new Error([params.source ?? params.topic, answer.error ?? `HTTP ${response.status}`].filter(Boolean).join(': '));
		await wait((seconds + tries) * 1000);
	}
}

const PERIODS = Symbol('periods');
/** The period the publisher gives for a cell when it gives no day, or undefined. */
const periodOf = (row, column) => row[PERIODS]?.[column];

/** Every row of a list, as objects, with the proof page of the version read. */
export async function rowsOf(source, options, filter = {}) {
	const rows = [];
	let offset = 0;
	let proof = null;
	while (offset !== null) {
		const page = await ask('get_source_rows', { source, limit: 100, offset, ...filter }, options);
		if (!page.readable || !page.columns?.length) throw new Error(`${source}: its rows cannot be read today`);
		const read = page.rows.map((row) => Object.fromEntries(page.columns.map((column, i) => [column, row[i] ?? ''])));
		for (const { row, column, ...period } of page.date_precisions ?? []) if (read[row]) read[row][PERIODS] = { ...read[row][PERIODS], [column]: period };
		rows.push(...read);
		proof = page.proof?.page ?? null;
		offset = page.next_offset ?? null;
	}
	return { rows, proof };
}

const named = (replacement) => (/^(n\/a|—|-|)$/i.test((replacement ?? '').trim()) ? null : replacement.trim());

/** The day written in English by Google Cloud ("October 20, 2026"); null for "or later", "No sooner than" and no date. */
export function dayOf(text) {
	if (!/^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(text)) return null;
	const time = Date.parse(`${text} UTC`);
	return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10);
}

const aliasesOf = (row) => (row['custom.aliases'] ?? '').split(',').map((a) => a.trim()).filter(Boolean);

/** The retirements already past. A date without an announcement (no replacement written) is an earliest day, not a retirement. */
function pastOf(source, rows, today) {
	if (source === GOOGLE) return rows.map((r) => ({ id: r['Model ID'], date: dayOf(r['Retirement date']) })).filter((r) => r.date && r.date <= today);
	const announced = rows.filter((r) => r.isEol === 'true' && DAY.test(r.eolFrom) && r.eolFrom <= today && !/^(n\/a|)$/i.test(r['custom.recommendedReplacement'].trim()));
	return announced.filter((r) => !aliasesOf(r).includes(named(r['custom.recommendedReplacement']))).map((r) => ({ id: r.name, date: r.eolFrom }));
}

const DATED = /-(\d{8}|\d{4}-\d{2}-\d{2})$/;

/** The other spellings of the same version: its one dated version, or its name without the day when no other version shares it. */
function spellingsOf(source, id, rows) {
	if (source === OPENAI) {
		const versions = aliasesOf(rows.find((r) => r.name === id) ?? {}).filter((a) => a !== id);
		return versions.length === 1 && versions[0].replace(DATED, '') === id ? versions : [];
	}
	if (source !== CLAUDE || !DATED.test(id)) return [];
	const stem = id.replace(DATED, '');
	return rows.filter((r) => r.name === stem || r.name.replace(DATED, '') === stem).length === 1 ? [stem] : [];
}

function replacementOf(source, id, rows) {
	if (source === GOOGLE) return named(rows.find((r) => r['Model ID'] === id)?.['Replacement model ID']);
	return named(rows.find((r) => r.name === id || aliasesOf(r).includes(id))?.['custom.recommendedReplacement']);
}

/** Every model with a retirement day, by identifier: { key, name, publisher, date, replacement, page, proof, host }. */
export async function modelDates(today, options) {
	const scheduled = [];
	let ownProof = null;
	let offset = 0;
	while (offset !== null) {
		const page = await ask('list_scheduled_changes', { topic: 'ai-models', kind: 'model_retirement', from: today, limit: 100, offset }, options);
		const unread = page.sources_not_read?.find(({ source }) => HOSTS[source] || source === OPENAI_OWN);
		if (unread) throw new Error(`${unread.source}: its dates cannot be read today`);
		scheduled.push(...page.scheduled);
		ownProof ??= page.sources_read?.find(({ source }) => source === OPENAI_OWN)?.proof?.page ?? null;
		offset = page.next_offset ?? null;
	}
	const models = new Map();
	for (const [source, host] of Object.entries(HOSTS)) {
		const { rows, proof } = await rowsOf(source, options);
		const aheadIn = (list) => scheduled.filter((s) => s.source === list && s.id).map(({ id, date, precision, last_day }) => ({ id, list, ...dateOf(date, precision && precision !== 'day' ? { period: date, precision, last_day } : null) }));
		// The publisher comes last: its day replaces the one of the list that repeats it.
		const dated = [...pastOf(source, rows, today), ...aheadIn(source), ...(source === OPENAI ? aheadIn(OPENAI_OWN) : [])];
		const ends = new Map(dated.map((d) => [d.id, d.date]));
		/** A new one that ends no later than the old one is no choice. */
		const lasting = (replacement, id, date) => (replacement === id || ends.get(replacement) <= date ? null : replacement);
		const nameOf = (id) => (source === OPENAI && rows.find((r) => spellingsOf(source, r.name, rows).includes(id))?.name) || id;
		for (const { id: written, date, period = null, list = source } of dated) {
			const id = nameOf(written);
			const isOwn = list === OPENAI_OWN;
			const element = { key: `${source}/${id}`, kind: 'model', name: id, publisher: isOwn ? 'OpenAI' : PUBLISHERS[host], date, period, replacement: lasting(replacementOf(source, id, rows), written, date), page: `https://changedon.com/${list}/`, proof: isOwn ? ownProof : proof, host };
			for (const spelling of [id, ...spellingsOf(source, id, rows)]) models.set(spelling, element);
		}
	}
	return models;
}

const PRODUCTS = { nodejs: 'Node.js', python: 'Python', debian: 'Debian', ubuntu: 'Ubuntu', 'alpine-linux': 'Alpine Linux', go: 'Go', ruby: 'Ruby', dotnet: '.NET', postgresql: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', redis: 'Redis', mongodb: 'MongoDB', django: 'Django', rails: 'Ruby on Rails', angular: 'Angular', laravel: 'Laravel', 'spring-boot': 'Spring Boot', 'aws-lambda': 'AWS Lambda runtime' };

/** The end written in one of these columns of a row, or null without a date. */
function endOfRow(row, columns = ['eolFrom', 'eol']) {
	const column = columns.find((c) => row[c] !== undefined);
	return DAY.test(row[column] ?? '') ? dateOf(row[column], periodOf(row, column)) : null;
}

/** The dated element of the versions a range allows, or null when their end is open, unknown or not certain. */
export async function rangeDates(product, options) {
	const source = `fin-support-${product}`;
	const { rows, proof } = await rowsOf(source, options);
	const ends = new Map(rows.map((row) => [row.name ?? row.cycle, endOfRow(row)]));
	const cycles = new Map([...ends].map(([cycle, end]) => [cycle, end?.date ?? null]));
	const elementOf = (range, today) => {
		const end = endOf(range, cycles, today);
		if (!end) return null;
		const [first, last] = [end.cycles[0], end.cycles.at(-1)];
		const versions = first === last ? first : `${first} to ${last}`;
		return { key: `${source}/${first === last ? first : `${first}-${last}`}`, kind: 'runtime', name: `${PRODUCTS[product]} ${versions}`, publisher: 'endoflife.date', date: end.date, period: end.cycles.map((cycle) => ends.get(cycle)).find(({ date }) => date === end.date).period, replacement: null, page: `https://changedon.com/${source}/`, proof };
	};
	return Object.assign(elementOf, { dated: [...cycles].filter(([, date]) => date).map(([cycle]) => `${source}/${cycle}`) });
}

/** The end of support of each cycle of a product. For AWS Lambda, the day AWS deprecates the runtime, not the day it blocks updates. */
export async function runtimeDates(product, options) {
	const source = `fin-support-${product}`;
	const { rows, proof } = await rowsOf(source, options);
	const dates = new Map();
	for (const row of rows) {
		const cycle = row.name ?? row.cycle;
		const end = endOfRow(row, product === 'aws-lambda' ? ['support'] : undefined);
		if (!cycle || !end) continue;
		dates.set(cycle, { key: `${source}/${cycle}`, kind: product === 'aws-lambda' ? 'deprecation' : 'runtime', name: `${PRODUCTS[product]} ${cycle}`, publisher: 'endoflife.date', ...end, replacement: null, page: `https://changedon.com/${source}/`, proof });
	}
	return dates;
}
