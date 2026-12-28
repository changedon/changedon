// Reads one number or one date the way it is written, and writes another in the same form; null when the form is not certain.

/** The furthest an outdated value may be from the one in force, as a ratio: past it, the unit or the mark is wrong. */
export const RATIO_MAX = 2;

const PLAIN = /^(-?)(\d+)(?:\.(\d+))?$/;

/** A decimal without leading nor trailing zeros ("12.50" gives "12.5"), or null when the text is not one. */
export function canonical(text) {
	const read = PLAIN.exec(String(text ?? '').trim());
	if (!read) return null;
	const digits = read[2].replace(/^0+(?=\d)/, '');
	const decimals = (read[3] ?? '').replace(/0+$/, '');
	const value = decimals ? `${digits}.${decimals}` : digits;
	return value === '0' ? '0' : `${read[1]}${value}`;
}

const decimalsOf = (value) => value.split('.')[1]?.length ?? 0;

/** Whether `short` is `exact` rounded or cut to fewer decimals. */
export function isRounded(short, exact) {
	const kept = decimalsOf(short);
	if (kept >= decimalsOf(exact)) return false;
	const step = 10 ** -kept;
	return Math.abs(Number(short) - Number(exact)) < step * 0.999999;
}

const isNear = (from, to) => Number(from) !== 0 && Number(to) / Number(from) <= RATIO_MAX && Number(to) / Number(from) >= 1 / RATIO_MAX;

const SPACE = '(?:[ \\u00A0\\u202F\\u2009]|\\uE000+)';
const LITERAL = /(?<![\w$.])\d[\d_]*(?:\.\d[\d_]*)?(?![\w$.])/g;
const TEXT = new RegExp(`(?<![\\p{L}\\p{N}_.,#])(?:\\d{1,3}(?<sep>${SPACE}|[.,'\\u2019_])\\d{3}(?:\\k<sep>\\d{3})*|\\d+)(?:(?<dec>[.,])\\d+)?(?![\\p{L}\\p{N}_]|[.,]\\d)`, 'gu');
const SPACE_ESCAPES = /\\u(?:00a0|202f|2009)|&(?:nbsp|thinsp|#160|#8239|#8201|#xa0|#x202f);/gi;
const SIGN_ESCAPES = /\\u(20ac|00a3|0024|00a5)|&(?:(euro|pound|dollar|yen|percnt)|#(\d+)|#x([0-9a-f]+));/gi;
const NAMED = { euro: '€', pound: '£', dollar: '$', yen: '¥', percnt: '%' };
const ADDRESSES = /\b[a-z][a-z+.-]*:\/\/[^\s<>"')]+/gi;
/** Stands for a character of the page that is not decoded here. */
const UNKNOWN = '';

/** The same text, at the same length, where only what may be a value keeps its digits. */
function masked(text, { literal, markup }) {
	let out = text.replace(ADDRESSES, (url) => '\0'.repeat(url.length)).replace(SPACE_ESCAPES, (e) => ''.repeat(e.length));
	out = out.replace(SIGN_ESCAPES, (e, unicode, name, decimal, hex) => {
		const code = unicode || hex ? Number.parseInt(unicode ?? hex, 16) : Number(decimal);
		return (name ? NAMED[name.toLowerCase()] : code < 0x10000 ? String.fromCharCode(code) : UNKNOWN).padEnd(e.length, '\0');
	});
	if (markup) out = out.replace(/<[^>]*>/g, (tag) => '\0'.repeat(tag.length)).replace(/&\w+;/g, (e) => UNKNOWN.repeat(e.length));
	return out.replace(literal ? /(?<!\p{N})[\p{L}_$][\p{L}\p{N}_$]*/gu : /(?<!\p{N})[\p{L}_][\p{L}\p{N}_]*/gu, (word) => (/\p{N}/u.test(word) ? 'x'.repeat(word.length) : word));
}

function literalForms(raw) {
	const [whole, decimals = ''] = raw.split('.');
	const grouped = whole.includes('_');
	if (decimals.includes('_') || (grouped && !/^\d{1,3}(_\d{3})+$/.test(whole)) || /^0\d/.test(whole)) return [];
	return [{ value: canonical(raw.replaceAll('_', '')), thousands: grouped ? '_' : '', decimal: '.', decimals: decimals.length, plain: true }];
}

const DECIMAL_WITH = { ',': '.', '.': ',' };

/** "Zone 1 950,00": the number without its first group, when a plain space may only separate two words. */
function tailOf(whole, sep, decimals) {
	const rest = sep === ' ' ? whole.slice(whole.indexOf(' ') + 1).replaceAll(' ', '') : '0';
	return rest.startsWith('0') ? null : canonical(decimals ? `${rest}.${decimals}` : rest);
}

function textForms(raw, { sep, dec }) {
	const at = dec ? raw.lastIndexOf(dec) : raw.length;
	const whole = raw.slice(0, at);
	const decimals = raw.slice(at + 1);
	if (/^0\d/.test(whole) || sep === dec && sep) return [];
	const digits = sep ? whole.replaceAll(sep, '') : whole;
	const forms = [];
	if (!(sep && whole.startsWith('0'))) {
		forms.push({ value: canonical(decimals ? `${digits}.${decimals}` : digits), thousands: sep ?? '', decimal: dec ?? DECIMAL_WITH[sep] ?? null, decimals: decimals.length, plain: !sep && digits.length > 3, tail: tailOf(whole, sep, decimals) });
	}
	if (!dec && DECIMAL_WITH[sep] && whole.split(sep).length === 2) {
		const [units, thousandths] = whole.split(sep);
		forms.push({ value: canonical(`${units}.${thousandths}`), thousands: '', decimal: sep, decimals: 3, plain: false });
	}
	return forms;
}

const CODES = new Set(Intl.supportedValuesOf('currency'));
const DOLLARS = { '': ['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD'], US: ['USD'], C: ['CAD'], CA: ['CAD'], CAD: ['CAD'], A: ['AUD'], AU: ['AUD'], NZ: ['NZD'], HK: ['HKD'], S: ['SGD'] };
const SIGNS = { '€': ['EUR'], '£': ['GBP'], '¥': ['JPY', 'CNY'], '%': ['PERCENT'] };
const WORDS = [[/^euros?$/i, ['EUR']], [/^dollars?$/i, DOLLARS['']], [/^pounds?$/i, ['GBP']], [/^percent$/i, ['PERCENT']], [/^pence$/i, ['PENCE']]];
const OTHER_UNITS = /^(?:k|m|md|mds|bn|thousand|millions?|billions?|milliers?|milliards?|cents?|centimes?|bps|p|yens?|francs?|livres?|zł|kr|kč|ft|lei|rs|лв)$/i;
const BLANK = '[ \\u00A0\\u202F\\u2009\\uE000\\0*]*';
const AFTER = new RegExp(`^${BLANK}(per cent\\b|pour cent\\b|[\\p{L}]+|[\\p{Sc}%\\u2030\\uE002])(\\p{Sc})?`, 'u');
const BEFORE = new RegExp(`(?:([A-Z]*)(\\p{Sc})|\\b([A-Z]{3})|(\\uE002))${BLANK}-?$`, 'u');

/** The units a sign may stand for; null when it is a plain word, [] when it is another unit. */
function unitsOf(sign) {
	if (/^(?:per|pour) cent$/i.test(sign)) return ['PERCENT'];
	if (SIGNS[sign]) return SIGNS[sign];
	if (sign === '$') return DOLLARS[''];
	if (!/^\p{L}+$/u.test(sign) || OTHER_UNITS.test(sign)) return [];
	return CODES.has(sign) ? [sign] : (WORDS.find(([word]) => word.test(sign))?.[1] ?? null);
}

/** Words that may follow a number and leave its unit unsaid. */
const NEUTRAL = /^(?:brut|net|gross|par|per|a|an|au|en|et|and|or|ou|de|du|depuis|since|from|for|pour|by|each|on|at|in|is|est|as|the|le|la|les|with|avec|sans|without|before|after|avant|apr\u00E8s|maximum|minimum|max|min)$/i;
const SCALED_SIGN = /(?<!\p{L})(?:k|m|md|mds|bn)\s?\p{Sc}|\p{Sc}\s?(?:k|m|bn)(?!\p{L})/iu;
const OTHER_WORD = /(?<!\p{L})(?:francs?|yens?|livres?|cents?|centimes?|dirhams?|dinars?|pesos?|roubles?|rubles?|roupies?|rupees?|yuans?|couronnes?|kron[aeor]+|forints?|zlotys?|rands?|reais|shekels?|kr|z\u0142|k\u010D|ft|lei|rs|swiss|bps|hundreds?|thousands?|millions?|billions?|milliers?|milliards?|k(?:eur|usd|gbp|chf)|m(?:eur|usd|gbp|chf))(?!\p{L})/iu;

const COMMON_CODES = new Set(['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'NZD', 'JPY', 'CNY', 'HKD', 'SGD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'INR', 'MXN', 'BRL', 'ZAR']);
const LETTERS = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+/gu;

/** Whether a line, the names of the program included, tells another currency than the unit, or a scale. */
export function namesOther(line, unit) {
	const spaced = line.replaceAll('_', ' ');
	if (SCALED_SIGN.test(spaced) || OTHER_WORD.test(spaced)) return true;
	const allowed = new Set((unit.match(/\p{L}+/gu) ?? []).map((w) => (/^euros?$/i.test(w) ? 'EUR' : w.toUpperCase())));
	const isOther = (code) => !allowed.has(code);
	const codes = (spaced.match(LETTERS) ?? []).filter((word) => CODES.has(word) || COMMON_CODES.has(word.toUpperCase()));
	if (codes.some((word) => isOther(word.toUpperCase()))) return true;
	const signs = spaced.match(/(?:(?<!\p{L})[A-Z]{1,3})?\$(?!\{)|(?!\$)\p{Sc}|(?<!\p{L})(?:euros?|dollars?|pounds?)(?!\p{L})/giu) ?? [];
	return signs.some((sign) => {
		const units = sign.length > 1 && sign.endsWith('$') ? (DOLLARS[sign.slice(0, -1).toUpperCase()] ?? []) : (unitsOf(sign) ?? []);
		return !units.some((u) => allowed.has(u));
	});
}

/** What the text around a number says of its unit: 'none', 'same' or 'other'. */
function unitAround(before, after, unit) {
	const word = /^\p{L}+/u.exec(unit)?.[0].toUpperCase() ?? '';
	const expected = word.startsWith('EURO') ? 'EUR' : word;
	if (namesOther(`${before} ${after}`, unit)) return 'other';
	const next = AFTER.exec(after);
	const previous = BEFORE.exec(before);
	const follows = next && !next[2] && /^\p{L}+$/u.test(next[1]) ? next[1] : '';
	const isCode = CODES.has(follows.toUpperCase());
	if (!previous && follows && !NEUTRAL.test(follows) && !(isCode && follows.toUpperCase() === expected) && !unitsOf(follows)?.includes(expected)) return 'other';
	const glued = /(?<!\p{L})(\p{L}{3})[ \u00A0\uE000\0*]*-?$/u.exec(before)?.[1].toUpperCase();
	if (CODES.has(glued) && glued !== expected && !NEUTRAL.test(glued)) return 'other';
	const said = [];
	if (next) said.push(next[2] && next[1].length <= 3 ? (next[2] === '$' ? (DOLLARS[next[1]] ?? []) : []) : unitsOf(next[1]));
	if (previous?.[2]) said.push(previous[2] === '$' ? (DOLLARS[previous[1]] ?? []) : previous[1] ? [] : (SIGNS[previous[2]] ?? []));
	else if (previous?.[3] && CODES.has(previous[3])) said.push([previous[3]]);
	else if (previous?.[4]) said.push([]);
	const units = said.filter(Boolean);
	if (!units.length) return 'none';
	return units.every((u) => u.includes(expected)) ? 'same' : 'other';
}

const OPENS = /(?:^|[\s\0*("'«|\p{Sc}]|\p{Sc}\s?-|[\s\0("']-)$/u;
const CLOSES = /^(?:$|[\s\0*)"'»|%\p{Sc}]|[.,;:!?](?:$|[\s\0*)"'|])|\/\s?\p{L})/u;
const ALONE = [/(?:^|[:|=>\0])[\s\0*]*-?$/, /^[\s\0*]*(?:\|[\s\0]*)?[.,;]?\s*$/];
const LABELS = /(?<!\p{L})(?:version|v|node|python|page|article|art|chapitre|chapter|section|step|\u00E9tape|n\u00B0|no)[\s.:]*$/iu;
const YEAR = /^(?:19|20)\d\d$/;

/** In a text, a number is a value when nothing is glued to it and it has its unit, or the end of its line or cell for itself. */
function standsAsValue(before, after, form, unitSaid) {
	if (!OPENS.test(before) || !CLOSES.test(after) || LABELS.test(before)) return false;
	if (unitSaid) return true;
	const isWhole = !/[^\s\0*]/.test(before + after);
	return isWhole || (ALONE[0].test(before) && ALONE[1].test(after) && !(YEAR.test(form.value) && !form.decimals && !form.thousands));
}

/** The numbers of a piece of a file, with their possible readings; `unread` when a digit belongs to none of them. */
export function numbersIn(text, { literal = false, markup = false } = {}) {
	const clean = masked(text, { literal, markup });
	const inTags = markup ? [...text.matchAll(/<[^>]*>/g)].flatMap(([tag]) => [...tag.matchAll(/=\s*["']?\s*(-?\d+(?:[.,]\d+)?)\s*(?=["'\s/>])/g)].map(([, number]) => canonical(number.replace(',', '.')))) : [];
	const numbers = [];
	let rest = clean;
	for (const match of clean.matchAll(literal ? LITERAL : TEXT)) {
		const raw = match[0];
		let start = match.index;
		const end = start + raw.length;
		rest = rest.slice(0, start) + '\0'.repeat(raw.length) + rest.slice(end);
		let forms = literal ? literalForms(raw) : textForms(raw, match.groups);
		const head = clean.slice(0, start);
		if (/[−–]$/.test(head)) forms = [];
		if (literal ? /(?:^|[=:,([?{>]|return)\s*-$/.test(head) : /(?:^|[\s\0("'])-$/.test(head)) {
			start -= 1;
			forms = forms.map((form) => ({ ...form, value: canonical(`-${form.value}`) }));
		}
		numbers.push({ start, end, forms: forms.map((form) => ({ ...form, thousands: separatorOf(text, clean, start, end, form.thousands) })), before: clean.slice(0, start), after: clean.slice(end), literal });
	}
	return { numbers, unread: numbers.some(({ forms }) => forms.some(({ value }) => inTags.includes(value))) || /\p{N}/u.test(rest) };
}

/** The separator as the file writes it: an escape such as &nbsp; stays an escape. */
function separatorOf(text, clean, start, end, separator) {
	if (!separator.startsWith('')) return separator;
	const from = clean.indexOf(separator, start);
	return from < end ? text.slice(from, from + separator.length) : separator;
}

/** `value` in the form of the old number, or null when the old one does not tell how to write it. */
export function writtenLike(form, value) {
	const [whole, decimals = ''] = value.replace('-', '').split('.');
	const shown = decimals.padEnd(form.decimals, '0');
	if (shown && !form.decimal) return null;
	if (whole.length > 3 && !form.thousands && !form.plain) return null;
	const grouped = form.thousands ? whole.replace(/\B(?=(\d{3})+$)/g, form.thousands) : whole;
	return `${value.startsWith('-') ? '-' : ''}${grouped}${shown ? form.decimal + shown : ''}`;
}

/**
 * Compares the only number of a text with the value in force.
 * Returns { same }, { ahead } when it is the announced one, { edit } when it is outdated, or { reason } when nothing may be written.
 */
export function judgeNumber({ numbers, unread }, { value, previous, next, unit }) {
	if (!numbers.length) return { reason: 'no value found on the marked line' };
	if (numbers.length > 1 || unread) return { reason: 'several numbers on the marked line: put the value on its own line' };
	const [number] = numbers;
	const { forms, start, end, before, after, literal } = number;
	const said = literal ? 'none' : unitAround(before, after, unit);
	if (said === 'other') return { reason: `the unit written is not the one of the reference (${unit})` };
	if (number.misplaced || (!literal && forms.length && !standsAsValue(before, after, forms[0], said === 'same'))) return { reason: 'the number of the marked line does not stand there as a value' };
	const same = forms.find((form) => form.value === value);
	if (same) return { same: true, form: same, start, end };
	if (next && forms.some((form) => form.value === next.value)) return { ahead: true };
	const known = forms.filter((form) => previous !== null && form.value === previous);
	const near = known.length ? known : forms.filter((form) => isNear(form.value, value));
	if (!forms.length) return { reason: 'number written in a form that is not read' };
	if (near.some(({ tail }) => tail && (tail === previous || tail === value || isNear(tail, value)))) return { reason: 'a space in the number may separate two numbers' };
	if (near.length !== 1) return { reason: `the value written is too far from the one in force (${value}): check the unit and the mark` };
	if (!known.length && isRounded(near[0].value, value)) return { reason: `written rounded, the exact value is ${value}` };
	return editOf(near[0], start, end, value);
}

/** The edit that writes `value` in place of a number read, or the reason why not. */
export function editOf(form, start, end, value) {
	const text = writtenLike(form, value);
	return text === null ? { reason: `the form written does not tell how to write ${value}` } : { edit: { start, end, text, was: form.value } };
}

const FRENCH = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ENGLISH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const two = (n) => String(n).padStart(2, '0');
const isDay = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

const DATE_FORMS = [
	{
		pattern: /(?<![\w-])(\d{4})-(\d{2})-(\d{2})(?![\w-])/g,
		read: ([, y, m, d]) => [y, m, d],
		write: () => (y, m, d) => `${y}-${two(m)}-${two(d)}`
	},
	{
		pattern: /(?<![\w/])(\d{2})\/(\d{2})\/(\d{4})(?![\w/])/g,
		read: ([, a, b, y]) => (Number(a) > 12 ? [y, b, a] : Number(b) > 12 ? [y, a, b] : null),
		write: ([, a]) => (y, m, d) => (Number(a) > 12 ? `${two(d)}/${two(m)}/${y}` : `${two(m)}/${two(d)}/${y}`)
	},
	{
		pattern: new RegExp(`(?<![\\w])(1er|[1-9]|[12]\\d|3[01]) (${FRENCH.join('|')}) (\\d{4})(?!\\w)`, 'g'),
		read: ([, d, m, y]) => [y, FRENCH.indexOf(m) + 1, Number.parseInt(d, 10)],
		write: () => (y, m, d) => `${d === 1 ? '1er' : d} ${FRENCH[m - 1]} ${y}`
	},
	{
		pattern: new RegExp(`(?<![\\w])([1-9]|[12]\\d|3[01]) (${ENGLISH.join('|')}) (\\d{4})(?!\\w)`, 'g'),
		read: ([, d, m, y]) => [y, ENGLISH.indexOf(m) + 1, d],
		write: () => (y, m, d) => `${d} ${ENGLISH[m - 1]} ${y}`
	},
	{
		pattern: new RegExp(`(?<![\\w])(${ENGLISH.join('|')}) ([1-9]|[12]\\d|3[01]), (\\d{4})(?!\\w)`, 'g'),
		read: ([, m, d, y]) => [y, ENGLISH.indexOf(m) + 1, d],
		write: () => (y, m, d) => `${ENGLISH[m - 1]} ${d}, ${y}`
	}
];

const WEEKDAY = /(?<!\p{L})(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:lun|mar|mercre|jeu|vendre|same)di|dimanche|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim)(?!\p{L})/iu;
const MONTH = new RegExp(`(?<!\\p{L})(?:${[...FRENCH, ...ENGLISH].join('|')})(?!\\p{L})`, 'iu');
const ORDINAL = /(?<![\p{L}\p{N}])(?:\d{1,2}(?:st|nd|rd|th|er|e)?|premier|first)(?![\p{L}\p{N}])/iu;
/** What a date cannot touch: an address, a file name, a range. */
const TOUCHES = [/[\p{L}\p{N}/]\s?[-\u2013/]\s?$|[=./#@?&_:~+\\]$/u, /^(?:[/_=@]|\.[\p{L}\p{N}]|\s?[-\u2013/]\s?[\p{L}\p{N}])/u];

/** Compares the only date of a text with the day given; same answers as judgeNumber. */
export function judgeDate(text, day) {
	const found = DATE_FORMS.flatMap((form) => [...text.matchAll(form.pattern)].map((match) => ({ form, match })));
	if (!found.length) return { reason: 'no date found on the marked line, in a form that is read' };
	if (found.length > 1) return { reason: 'several dates on the marked line: put the date on its own line' };
	const [{ form, match }] = found;
	const before = text.slice(0, match.index);
	const after = text.slice(match.index + match[0].length);
	if (WEEKDAY.test(text)) return { reason: 'the day of the week is written next to the date' };
	if (TOUCHES[0].test(before) || TOUCHES[1].test(after)) return { reason: 'the date is part of an address or of a range' };
	const around = `${before} ${after}`;
	if (/\p{L}/u.test(match[0]) ? ORDINAL.test(around) : MONTH.test(around)) return { reason: 'another day stands next to the date' };
	const parts = form.read(match)?.map(Number);
	if (!parts || !isDay(...parts)) return { reason: `${match[0]} reads as two different days, or as none` };
	const start = match.index;
	const end = start + match[0].length;
	const written = `${parts[0]}-${two(parts[1])}-${two(parts[2])}`;
	if (written === day) return { same: true, written };
	return { written, edit: { start, end, text: form.write(match)(...day.split('-').map(Number)) } };
}
