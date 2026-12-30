// Reads on changedon.com the value in force of a reference, the one announced next or the day it is due, and the days dated ahead.
// A request names a public reference or a public list, never the value the repository holds.
import { ask as askApi } from './calendar.mjs';
import { inWords } from './period.mjs';
import { isReadAtPublisher } from './publishers.mjs';
import { canonical } from './values.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VALUE = /^([a-z0-9]+(?:-[a-z0-9]+)+)(:since)?$/;
/** Lists that repeat what publishers say: their dates are told, never written in a file. */
const RELAYS = new Set(['endoflife.date', 'models.dev', 'BerriAI (LiteLLM)']);
/** States of a value that can be compared and written: two official sources, or one read twice. */
const SURE = new Set(['confirmed', 'single_source']);
const DATED = /^([A-Za-z0-9][A-Za-z0-9._-]{1,80})\/(\S+)$/;
const isDay = (text) => DAY.test(text ?? '');

/** What a mark names: { code, since } for a value, { source, id } for a day to come; null for neither. */
export function readReference(text) {
	const value = VALUE.exec(text);
	if (value) return { code: value[1], since: Boolean(value[2]) };
	const dated = DATED.exec(text);
	return dated ? { source: dated[1], id: dated[2] } : null;
}

/** Asks once per question; an answer that cannot be read is { reason }, never a value. */
export function officialReader({ fetch: send, userAgent, today }) {
	const asked = new Map();
	async function ask(path, params) {
		try {
			return await askApi(path, params, { fetch: send, userAgent });
		} catch (error) {
			return { reason: `changedon.com could not be read: ${error.message}`, unread: true };
		}
	}
	const once = (key, read) => {
		if (!asked.has(key)) asked.set(key, read());
		return asked.get(key);
	};

	async function readValue(code) {
		const list = await once('references', () => ask('check_reference_value', {}));
		if (list.reason) return list;
		if (!list.references?.some((r) => r.reference === code)) return { reason: 'unknown reference' };
		const result = await ask('check_reference_value', { reference: code, date: today });
		if (result.reason) return result;
		if (result.state && !SURE.has(result.state)) return { reason: `the value is not confirmed yet at changedon.com (${result.state})` };
		const value = canonical(result.value);
		if (result.reference !== code || result.readable !== true || value === null) return { reason: 'no value in force could be read at the publisher today', unread: result.readable === false };
		if (!isDay(result.since) || result.since > today) return { reason: 'the day the value runs from could not be read' };
		const next = result.next && isDay(result.next.from) && result.next.from > today ? { value: canonical(result.next.value), from: result.next.from } : null;
		return {
			name: result.name,
			publisher: result.publisher,
			source: result.source,
			unit: result.unit ?? '',
			value,
			since: result.since,
			sinceIsMinimum: result.since_is_minimum === true,
			previous: canonical(result.previous?.value),
			next: next?.value ? next : null,
			review: !next?.value && isDay(result.review?.from) && result.review.from > today ? { from: result.review.from, name: String(result.review.name ?? '').trim() || 'Next review' } : null,
			page: result.cite?.url ?? '',
			proof: result.proof?.page ?? null
		};
	}

	async function readScheduled(source) {
		const rows = [];
		let last;
		for (let offset = 0; offset !== null; offset = last.next_offset ?? null) {
			last = await ask('list_scheduled_changes', { source, limit: 100, offset });
			if (last.reason) return last;
			rows.push(...(last.scheduled ?? []));
		}
		if (last.sources_not_read?.length) return { reason: 'the list could not be read today', unread: true };
		return { rows, proof: last.sources_read?.[0]?.proof?.page ?? null, publisher: /\((.+)\), change history kept/.exec(last.cite?.text ?? '')?.[1] ?? null };
	}

	async function readDay(source, id) {
		const list = await once(`list ${source}`, () => readScheduled(source));
		if (list.reason) return list;
		if (RELAYS.has(list.publisher)) return { reason: `its dates are read on ${list.publisher}, not at the publisher: nothing is written from them` };
		const named = list.rows.filter((row) => row.id === id);
		const vague = named.find((row) => row.precision && row.precision !== 'day');
		if (vague) return { reason: `the publisher gives no day: ${inWords(vague.date)}` };
		const rows = named.filter((row) => isDay(row.date) && row.date >= today);
		const days = new Set(rows.map((row) => row.date));
		if (!days.size) return { reason: 'no day to come under this reference' };
		if (days.size > 1) return { reason: `several days to come: ${[...days].join(', ')}` };
		return { name: `${rows[0].label ?? id}, ${rows[0].name}`, publisher: list.publisher ?? rows[0].name, source, day: rows[0].date, page: rows[0].page, proof: list.proof };
	}

	/** Where a source is read, and on which day it was last read. */
	async function readOrigin(source) {
		const record = await ask('get_source', { source });
		if (record.reason) return record;
		if (!isDay(record.last_read)) return { reason: 'changedon.com does not say when it was last read' };
		return { isPublisher: isReadAtPublisher(record), lastRead: record.last_read, every: Math.max(1, Number(record.read_every_days) || 1) };
	}

	return {
		origin: (source) => once(`origin ${source}`, () => readOrigin(source)),
		value: (code) => once(`value ${code}`, () => readValue(code)),
		day: (source, id) => once(`day ${source}/${id}`, () => readDay(source, id))
	};
}
