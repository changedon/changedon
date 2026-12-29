// Keeps the lists marked "changedon: <name>" up to "changedon: end" equal to the ones their publishers give today: one item per line, written as the lines already there.
import { createHash } from 'node:crypto';
import { rowsOf } from './calendar.mjs';
import { PULL } from './finding.mjs';

const YEAR = /^\d{4}$/;
const column = (name) => (rows) => rows.map((row) => row[name]).filter(Boolean);
const ranges = (...names) => (rows) => rows.map((row) => names.map((name) => row[name]).find(Boolean)).filter(Boolean);
const days = (keep = () => true) => (rows, year) => rows.filter((row) => keep(row) && row.date.startsWith(`${year}-`)).map((row) => row.date);

/** The lists that can be marked: those whose licence lets their items out. A "rates" list gives a number per code; a "partial" one is chosen by its owner, so nothing is ever added to it. */
const LISTS = {
	'ai-robots': { source: 'ia-robots-liste', name: 'AI crawlers and agents', publisher: 'ai.robots.txt', items: (rows) => column('key')(rows).filter((key) => !key.startsWith('__')), shape: '[\\w][\\w ./-]*?' },
	'googlebot-ip-ranges': { source: 'google-googlebot-plages-ip', name: 'Googlebot IP ranges', publisher: 'Google', items: ranges('ipv4Prefix', 'ipv6Prefix'), families: true, shape: '[\\da-fA-F:.]+/\\d+', isBare: true },
	'top-level-domains': { source: 'iana-domaines-premier-niveau', name: 'Top-level domains', publisher: 'IANA', items: column('tld'), shape: '[A-Za-z\\d-]+' },
	'public-holidays-fr': { source: 'fr-jours-feries', name: 'Public holidays in metropolitan France', publisher: 'Etalab', items: days(), shape: '\\d{4}-\\d{2}-\\d{2}', yearly: true },
	'public-holidays-england-and-wales': { source: 'uk-jours-feries', name: 'Bank holidays in England and Wales', publisher: 'GOV.UK', items: days((row) => row.division === 'england-and-wales'), shape: '\\d{4}-\\d{2}-\\d{2}', yearly: true },
	// OP_ opens the codes the Office keeps for itself (OP_DATPRO, provisional data). A last day to come is still a day of use.
	currencies: { source: 'eu-op-monnaies-codes', name: 'Currency codes in use', publisher: 'Publications Office of the European Union', items: (rows, year, today) => rows.filter((row) => !/^OP_/.test(row.code) && !(row.end_use && row.end_use < today)).map((row) => row.code), shape: '[A-Z]{3}', partial: true },
	'eu-standard-vat-rates': { source: 'ue-taux-tva-27-pays', name: 'Standard VAT rates of the EU', publisher: 'European Commission', rates: (rows) => new Map(rows.map((row) => [row['Country code'], row['Standard rate']])), shape: '[A-Z]{2}' }
};
const SAME_CODE = { GR: 'EL' };

const START = /^\s*(?:#|\/\/|\/\*|<!--|;|--)\s*changedon:\s*(\S+)\s*(?:\*\/|-->)?\s*$/;
const END = /^\s*(?:#|\/\/|\/\*|<!--|;|--)\s*changedon:\s*end\s*(?:\*\/|-->)?\s*$/;
const NAMES_SHOWN = 20;
const LINE_MAX = 500;
const QUOTED = /['"`]$/;
/** What may follow an item: its quote and the punctuation that closes it, never a word that would be copied on other lines. */
const CLOSING = /^['"`]?[ \t]*[;)\]}]*$/;
const isMarkdown = (path) => /\.mdx?$/i.test(path);
const isList = (reference) => Object.hasOwn(LISTS, reference.split('/')[0]);

/** Whether a mark opens or closes a list, which is not one value. */
export const isListMark = ({ reference, path }) => !isMarkdown(path) && (reference === 'end' || isList(reference));

const quoted = (text) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** The marked lists of a file: { reference, line, first, last } with the line numbers of its items, or a reason. */
export function listsIn(text) {
	if (!text.includes('changedon:')) return [];
	const lines = text.split('\n').map((line) => (line.length > LINE_MAX ? '' : line));
	const found = [];
	for (const [index, line] of lines.entries()) {
		const [, reference] = START.exec(line) ?? [];
		if (!reference || !isList(reference)) continue;
		const last = lines.findIndex((l, i) => i > index && START.test(l));
		if (last < 0 || !END.test(lines[last])) found.push({ reference, line: index + 1, reason: 'no "changedon: end" comment closes the list' });
		else found.push({ reference, line: index + 1, first: index + 1, last });
	}
	return found;
}

/** Where an item stands in a line as a whole word; -1 when it does not. */
function placeIn(line, item) {
	const at = line.toLowerCase().indexOf(item.toLowerCase());
	return at < 0 || /[\w-]/.test(line[at - 1] ?? '') || /[\w-]/.test(line[at + item.length] ?? '') ? -1 : at;
}

/** Whether any item can be written there: between quotes, or alone after a label such as "User-agent: " or a dash. */
function holdsAnyItem(before, after, isBare) {
	if (!CLOSING.test(after)) return false;
	const quote = QUOTED.exec(before)?.[0];
	return quote ? after.startsWith(quote) : isBare || (!after && /(^|:)[ \t-]*$/.test(before));
}

/** What surrounds the item on every line: read on a line that holds an official item, then required of all the others. */
function formOf(lines, officials, { shape, isBare = false }) {
	const known = [...officials].sort((a, b) => b.length - a.length);
	for (const line of lines) {
		for (const item of known) {
			const at = placeIn(line, item);
			if (at < 0) continue;
			const before = line.slice(0, at);
			const after = line.slice(at + item.length).replace(/,?\s*$/, '');
			if (!holdsAnyItem(before, after, isBare) || known.some((other) => placeIn(before, other) >= 0 || placeIn(after, other) >= 0)) continue;
			const pattern = new RegExp(`^${quoted(before)}(${shape})${quoted(after)}(,?)\\s*$`);
			if (lines.every((l) => pattern.test(l))) return { before, after, pattern };
		}
	}
	return null;
}

const isSorted = (items) => items.every((item, i) => !i || items[i - 1].toLowerCase() <= item.toLowerCase());

/** The items to write: those kept in their order, the new ones at their place in a sorted list, else at the end. */
function merged(present, kept, added) {
	if (!isSorted(present)) return [...kept, ...added];
	return [...kept, ...added].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
}

const FAMILIES = [/\d+\.\d+\.\d+\.\d+\/\d+/, /[\da-f]*:[\da-f:]*:[\da-f:]*\/\d+/i];

/** The items of the one address family a list holds, or all of them when it holds both. */
function sameFamily(lines, items) {
	const only = FAMILIES.find((family) => lines.every((line) => family.test(line)));
	return only ? items.filter((item) => only.test(item)) : items;
}

/** The lines of a list brought up to date: { same }, { lines, added, removed } or { reason }. */
export function judgeList(lines, officials, list) {
	if (lines.length < 2) return { reason: 'a list needs two items at least, to show how it is written' };
	const form = formOf(lines, officials, list);
	if (!form) return { reason: 'the list is not one item per line, all written the same way' };
	const read = lines.map((line) => form.pattern.exec(line));
	const present = read.map(([, item]) => item);
	const wanted = new Map(officials.map((item) => [item.toLowerCase(), item]));
	const held = new Set(present.map((item) => item.toLowerCase()));
	const removed = present.filter((item) => !wanted.has(item.toLowerCase()));
	const kept = present.filter((item) => wanted.has(item.toLowerCase()));
	const lowered = present.every((item) => item === item.toLowerCase());
	const added = list.partial ? [] : [...wanted].filter(([key]) => !held.has(key)).map(([key, item]) => (lowered ? key : item));
	if (!added.length && !removed.length) return { same: true };
	if (removed.length > present.length / 2) return { reason: `${removed.length} of its ${present.length} items are not in the list of the publisher: is it the right one?` };
	const commas = read.some(([, , comma]) => comma);
	const lastComma = read.at(-1)[2];
	const items = merged(present, kept, added);
	return { added, removed, gap: 0, lost: removed.length / present.length, lines: items.map((item, i) => `${form.before}${item}${form.after}${i === items.length - 1 ? lastComma : commas ? ',' : ''}`) };
}

const RATE = /^(\W*)([A-Z]{2})(\W+)(\d+(?:\.\d+)?)(\D*)$/;
const decimalsOf = (written) => written.split('.')[1]?.length ?? 0;
const rateLike = (old, rate) => Number(rate).toFixed(Math.max(decimalsOf(old), decimalsOf(rate)));

/** The rates of a list brought up to date: only a number changes, never which codes are there. */
export function judgeRates(lines, official) {
	const read = lines.map((line) => RATE.exec(line));
	if (read.some((r) => !r)) return { reason: 'the list is not one country code and one rate per line' };
	if (read.some(([, , , between]) => between.endsWith('-'))) return { reason: 'a rate follows a dash: a minus sign, or a separator' };
	const rateOf = ([, , code]) => official.get(SAME_CODE[code] ?? code);
	const unknown = read.find((r) => !/^\d+(\.\d+)?$/.test(rateOf(r) ?? ''));
	if (unknown) return { reason: `the publisher gives no rate for ${unknown[2]}` };
	const differs = read.filter((r) => Number(r[4]) !== Number(rateOf(r)));
	if (!differs.length) return { same: true };
	if (differs.length > read.length / 2) return { reason: 'most of its rates differ: another unit, or another rate' };
	const written = read.map((r) => (differs.includes(r) ? `${r[1]}${r[2]}${r[3]}${rateLike(r[4], rateOf(r))}${r[5]}` : r[0]));
	return { lines: written, gap: Math.max(...differs.map((r) => Math.abs(Number(rateOf(r)) - Number(r[4])) / Number(r[4]))), changed: differs.map((r) => `${r[2]} ${r[4]} to ${rateOf(r)}`) };
}

/** The judgement of the lines of one mark, whose line endings are kept. */
function judge(written, official) {
	if (written.some((line) => line.length > LINE_MAX)) return { reason: 'one of its lines is too long' };
	const ending = written.every((line) => line.endsWith('\r')) ? '\r' : '';
	const lines = written.map((line) => (ending ? line.slice(0, -1) : line));
	if (lines.some((line) => line.endsWith('\r'))) return { reason: 'its lines do not all end the same way' };
	const judged = official.rates ? judgeRates(lines, official.items) : judgeList(lines, official.families ? sameFamily(lines, official.items) : official.items, official);
	return judged.lines ? { ...judged, lines: judged.lines.map((line) => line + ending) } : judged;
}

async function officialList(reference, options) {
	const [name, year] = reference.split('/');
	const list = LISTS[name];
	if (list.yearly ? !YEAR.test(year ?? '') : year !== undefined) return { reason: list.yearly ? `a year is needed: ${name}/2027` : 'no year goes with this list' };
	try {
		const { rows, proof } = await rowsOf(list.source, options);
		const items = list.rates ? list.rates(rows) : [...new Set(list.items(rows, year, options.today))];
		if (!(items.size ?? items.length)) return { reason: 'the publisher gives no item for it today' };
		const written = new RegExp(`^(?:${list.shape})$`);
		if ([...(list.rates ? items.keys() : items)].some((item) => !written.test(item))) return { reason: 'the publisher gives an item that is not written as the others: nothing is taken from this list today' };
		return { ...list, items, proof, page: `https://changedon.com/${list.source}/` };
	} catch (error) {
		return { reason: `changedon.com could not be read: ${error.message}`, unread: true };
	}
}

const shown = (items) => `${items.slice(0, NAMES_SHOWN).join(', ')}${items.length > NAMES_SHOWN ? ` and ${items.length - NAMES_SHOWN} more` : ''}`;

function inWords({ added = [], removed = [], changed = [] }) {
	return [added.length && `${added.length} added: ${shown(added)}`, removed.length && `${removed.length} removed: ${shown(removed)}`, changed.length && `${changed.length} changed: ${shown(changed)}`].filter(Boolean).join('; ');
}

const countsOf = (places) => ['added', 'removed', 'changed'].map((kind) => [kind, Math.max(...places.map((p) => p.judged[kind]?.length ?? 0))]).filter(([, n]) => n).map(([kind, n]) => `${n} ${kind}`).join(', ');

/** A name for what is written, whatever else moves at the publisher: the same change is never proposed twice. */
function digestOf(outdated) {
	const written = outdated.map(({ mark, judged }) => [mark.path, ...['added', 'removed', 'changed'].map((kind) => [...(judged[kind] ?? [])].sort())]);
	return createHash('sha256').update(JSON.stringify(written.sort((a, b) => (a[0] < b[0] ? -1 : 1)))).digest('hex').slice(0, 12);
}

function placeOf({ mark, judged }) {
	const lines = mark.text.split('\n');
	const start = lines.slice(0, mark.first).join('\n').length + 1;
	const end = start + lines.slice(mark.first, mark.last).join('\n').length;
	return { path: mark.path, line: mark.line, old: `${mark.last - mark.first} lines`, new: inWords(judged), isSince: false, edit: { start, end, text: judged.lines.join('\n'), gap: judged.gap, lost: judged.lost ?? 0 } };
}

/** What the marked lists call for, in the form the marked values have: { changes, aside, read, right, unread }. */
export async function changesOfLists(files, options) {
	const groups = new Map();
	for (const { path, text } of files.filter((f) => !isMarkdown(f.path))) {
		for (const mark of listsIn(text)) groups.set(mark.reference, [...(groups.get(mark.reference) ?? []), { ...mark, path, text }]);
	}
	const result = { changes: [], aside: [], read: [], right: 0, unread: 0 };
	const leave = (mark, reason) => result.aside.push({ fact: mark.reference, path: mark.path, line: mark.line, reason });
	for (const [reference, marks] of groups) {
		const official = await officialList(reference, options);
		if (!official.reason) result.read.push(reference);
		if (official.unread) result.unread += marks.length;
		const outdated = [];
		for (const mark of marks) {
			const lines = mark.text.split('\n').slice(mark.first, mark.last);
			const reason = mark.reason ?? official.reason ?? (lines.length ? null : 'the list is empty: write two items to show how it is written');
			const judged = reason ? { reason } : judge(lines, official);
			if (judged.reason) leave(mark, judged.reason);
			else if (judged.same) result.right += 1;
			else outdated.push({ mark, judged });
		}
		if (!outdated.length) continue;
		const version = digestOf(outdated);
		const places = outdated.map(placeOf);
		result.changes.push({ fact: reference, name: official.name, publisher: official.publisher, ends: false, old: [...new Set(places.map((p) => p.old))].join(', '), new: countsOf(outdated), from: null, announced: false, days: null, page: official.page, proof: official.proof, gesture: PULL, version, source: LISTS[reference.split('/')[0]].source, places });
	}
	return result;
}
