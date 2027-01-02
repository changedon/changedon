// Reads on changedon.com the dates of AI models and runtimes. A request names a public list, never something found in the repository.
import { dateOf } from './period.mjs';
import { endOf } from './versions.mjs';

const API = 'https://changedon.com/api/v1';
const OPENAI = 'ia-retraits-modeles-openai';
const CLAUDE = 'ia-retraits-modeles-claude';
const GOOGLE = 'ia-google-cloud-retraits';
const HOSTS = { [OPENAI]: 'openai', [CLAUDE]: 'claude', [GOOGLE]: 'google-cloud' };
const PUBLISHERS = { openai: 'OpenAI, read on endoflife.date', claude: 'Anthropic, read on endoflife.date', 'google-cloud': 'Google Cloud' };
/** The lists where the publisher itself dates its models, by the list that repeats them: a day to come is given under either one. */
const AT_PUBLISHER = { 'ia-openai-specification-api': { list: OPENAI, publisher: 'OpenAI' }, 'ia-anthropic-sdk-modeles': { list: CLAUDE, publisher: 'Anthropic' } };
const listOf = (source) => AT_PUBLISHER[source]?.list ?? source;
/** changedon.com renamed its lists on 2026-12-29. The keys keep the former names: an issue already open is found by them. */
const FORMER_NAMES = { 'ai-model-retirements-openai': OPENAI, 'ai-model-retirements-claude': CLAUDE, 'ai-google-cloud-retirements': GOOGLE, 'ai-openai-api-specification': 'ia-openai-specification-api', 'ai-anthropic-sdk-models': 'ia-anthropic-sdk-modeles' };
const formerName = (source) => FORMER_NAMES[source] ?? source;
const LONGEST_WAIT_S = 60;
const TRIES_MAX = 6;
const ANSWER_MAX_MS = 30_000;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One list that gives nothing today: the others can still be read. A limit reached or a server that is down is not this error. */
export class ListUnread extends Error {}

/** One answer of the API. Too many calls at once from an address range is waited out; the hourly limit is not. */
export async function ask(path, params, { fetch: send, userAgent, wait = pause }) {
	for (let tries = 1; ; tries += 1) {
		const response = await send(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { accept: 'application/json', 'user-agent': userAgent }, signal: AbortSignal.timeout(ANSWER_MAX_MS) });
		const answer = await response.json().catch(() => ({}));
		if (response.ok && !answer.error && answer.result) return answer.result;
		const seconds = Number(/(?:retry|again) in (\d+) seconds?/i.exec(answer.error ?? '')?.[1] ?? Infinity);
		if (response.status !== 429 || seconds > LONGEST_WAIT_S || tries === TRIES_MAX) {
			const Kind = response.status !== 429 && response.status < 500 ? ListUnread : Error;
			throw new Kind([params.source ?? params.topic, answer.error ?? `HTTP ${response.status}`].filter(Boolean).join(': '));
		}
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
		if (!page.readable || !page.columns?.length) throw new ListUnread(`${source}: its rows cannot be read today`);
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

/** Every dated fact of a scope, page after page; `check` sees each page. */
async function scheduledOf(scope, options, check) {
	const scheduled = [];
	let offset = 0;
	while (offset !== null) {
		const page = await ask('list_scheduled_changes', { ...scope, limit: 100, offset }, options);
		check(page);
		scheduled.push(...page.scheduled);
		offset = page.next_offset ?? null;
	}
	return scheduled;
}

const writtenDate = ({ date, precision, last_day }) => dateOf(date, precision && precision !== 'day' ? { period: date, precision, last_day } : null);

/** Every model with a retirement day, by identifier: { key, name, publisher, date, replacement, page, proof, host }. */
export async function modelDates(today, options) {
	const scheduled = await scheduledOf({ topic: 'ai-models', kind: 'model_retirement', from: today }, options, (page) => {
		const unread = page.sources_not_read?.find(({ source }) => HOSTS[listOf(formerName(source))]);
		if (unread) throw new Error(`${unread.source}: its dates cannot be read today`);
	});
	for (const row of scheduled) row.source = formerName(row.source);
	const proofs = new Map();
	for (const source of Object.keys(AT_PUBLISHER)) if (scheduled.some((s) => s.source === source)) proofs.set(source, (await ask('get_source_rows', { source, limit: 1, offset: 0 }, options)).proof?.page ?? null);
	const models = new Map();
	for (const [source, host] of Object.entries(HOSTS)) {
		const { rows, proof } = await rowsOf(source, options);
		const ahead = scheduled.filter((s) => listOf(s.source) === source && s.id).map(({ id, replacement, source: readIn, ...when }) => ({ id, readIn, replacement, ...writtenDate(when) }));
		const dated = [...pastOf(source, rows, today), ...ahead];
		const told = new Map(ahead.map((s) => [s.id, s.date]));
		const covered = new Set();
		for (const { id, date, period = null, readIn = source, replacement } of dated) {
			// The key keeps the name of the first list, whichever gives the day: an open issue is found by it.
			const element = { key: `${source}/${id}`, kind: 'model', name: id, publisher: AT_PUBLISHER[readIn]?.publisher ?? PUBLISHERS[host], date, period, replacement: replacementOf(source, id, rows) ?? named(replacement), page: `https://changedon.com/${readIn}/`, proof: proofs.get(readIn) ?? proof, host };
			if (!covered.has(id)) models.set(id, element);
			// Two names of one version with the same day are one fact; with two days, each keeps its own.
			for (const spelling of spellingsOf(source, id, rows).filter((s) => (told.get(s) ?? date) === date)) {
				models.set(spelling, element);
				covered.add(spelling);
			}
		}
	}
	// A new one that ends no later than the old one is no choice.
	for (const element of models.values()) if (element.replacement === element.name || models.get(element.replacement)?.date <= element.date) element.replacement = null;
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

/** The clouds, by the day their publisher writes: `kind` is the day that counts, `relay` the copy read for the versions the publisher no longer lists. */
const CLOUDS = {
	'github-runners': { name: 'GitHub Actions runner', source: 'fin-support-github-runners-editeur', publisher: 'GitHub', kind: 'end_of_life' },
	'github-actions-node': { name: 'GitHub Actions runtime', source: 'fin-support-github-actions-node-editeur', publisher: 'GitHub', kind: 'end_of_life' },
	'azure-functions': { name: 'Azure Functions runtime', source: 'fin-support-azure-functions-editeur', publisher: 'Microsoft', kind: 'end_of_life' },
	'github-rest-api': { name: 'GitHub REST API version', source: 'fin-support-github-rest-api-editeur', publisher: 'GitHub', kind: 'end_of_life' },
	'google-cloud-functions': { name: 'Google Cloud Run functions runtime', source: 'fin-support-google-cloud-functions-editeur', publisher: 'Google Cloud', kind: 'end_of_active_support' },
	'google-app-engine': { name: 'Google App Engine runtime', source: 'fin-support-google-app-engine-editeur', publisher: 'Google Cloud', kind: 'end_of_active_support' },
	'amazon-eks': { name: 'Amazon EKS', source: 'fin-support-amazon-eks-editeur', publisher: 'Amazon Web Services', kind: 'end_of_life', relay: 'fin-support-amazon-eks' },
	'azure-kubernetes-service': { name: 'Azure Kubernetes Service', relay: 'fin-support-azure-kubernetes-service' }
};
const FIRST_DAY = '2015-01-01';

async function cloudDates({ name, source, publisher, kind, relay }, options) {
	const dates = new Map();
	const add = (from, cycle, by, end, proof) => dates.set(cycle, { key: `${from}/${cycle}`, kind: 'runtime', name: `${name} ${cycle}`, publisher: by, ...end, replacement: null, page: `https://changedon.com/${from}/`, proof });
	if (relay) {
		const { rows, proof } = await rowsOf(relay, options);
		for (const row of rows) if (endOfRow(row)) add(relay, row.name ?? row.cycle, 'endoflife.date', endOfRow(row), proof);
	}
	if (source) {
		const readable = ({ sources_not_read: missing }) => {
			if (missing?.length) throw new ListUnread(`${source}: its dates cannot be read today`);
		};
		for (const dated of await scheduledOf({ source, kind, from: FIRST_DAY }, options, readable)) add(source, dated.id, publisher, writtenDate(dated), null);
	}
	return dates;
}

const GOOGLE_ADS = 'google-ads-abandons';

/** The last day of a month written in English ("February 2027"), with the period; null for any other text. */
function monthOf(text) {
	const start = /^[A-Z][a-z]+ \d{4}$/.test(text) ? new Date(`1 ${text} UTC`) : null;
	if (!start || Number.isNaN(start.getTime())) return null;
	const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
	return dateOf(last, { period: last.slice(0, 7), precision: 'month', last_day: last });
}

/** The major versions of the Google Ads API: a minor one stops with its major one, and is not written in a call. */
async function googleAdsDates(options) {
	const { rows, proof } = await rowsOf(GOOGLE_ADS, options);
	return new Map(rows.flatMap((row) => {
		const cycle = /^v\d+(?![.\d])/.exec(row['API version'])?.[0];
		const end = cycle && monthOf(row['Sunset date']);
		return end ? [[cycle, { key: `${GOOGLE_ADS}/${cycle}`, kind: 'runtime', name: `Google Ads API ${cycle}`, publisher: 'Google', ...end, replacement: null, page: `https://changedon.com/${GOOGLE_ADS}/`, proof }]] : [];
	}));
}

/** The end of support of each cycle of a product. For AWS Lambda, the day AWS deprecates the runtime, not the day it blocks updates. */
export async function runtimeDates(product, options) {
	if (product === 'google-ads-api') return googleAdsDates(options);
	if (CLOUDS[product]) return cloudDates(CLOUDS[product], options);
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
