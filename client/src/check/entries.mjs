// Reads the brackets of a file once, to tell what stands beside a value in the same object or call. No parser: strings and comments are blanked.

import { DESCRIBING } from './catalogues.mjs';

const HASH_COMMENTS = /\.(py|rb|sh|bash|ya?ml|toml|tf|ps1)$/i;
const YAML = /\.ya?ml$/i;
const LINE_MAX = 2000;
const NEAR_LINES = 40;
const PRICE = /^(usd|costs?|pric(e|es|ing)|\w*(cost|price)_?per_?\w+|\w+_?per_?(\d*[km]|million|thousand|mtok|\d*[km]?_?tokens?)|(input|output|prompt|completion|cached)_?\w*(cost|price))$/i;
/** What only a description of a model says, never the options of a call. */
const FEATURE = /^(supports(?!Strict)(_|[A-Z])\w*|supported_?([Pp]arameters|[Ff]eatures|[Mm]ethods|[Mm]odalities)|knowledge_?[Cc]ut_?[Oo]ff)$/;
/** What only a call says. */
const CALLED = /(?<![\w-])(prompt|messages|instructions|system|stream|input|contents)\s*(?=[,:=\n]|$)(?!\s*[:=]\s*[\d.$])/i;
const KEY = /(?<![\w-])([A-Za-z_]\w*)\s*([:=])\s*(\S?)/g;

/** What opens a text right after it: r"", f'' and the like. */
const TEXT_PREFIX = /(^|\W)(r|f|b|u|rf|fr|br|rb)$/i;
const REGEX = /^\/(?:[^/\\[\]]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[a-z]*/;

/** The text that starts at a place of a line: its length, and what of it is kept; null when a quote is an apostrophe. */
function textAtQuote(line, at, isRust) {
	const quote = line[at];
	if (quote === "'" && isRust) return { length: /^'(?:\\.|[^\\'])'/.exec(line.slice(at, at + 5))?.[0].length ?? 1, kept: '' };
	if (quote === "'" && /\w/.test(line[at - 1] ?? '') && !TEXT_PREFIX.test(line.slice(Math.max(0, at - 3), at))) return null;
	let end = at + 1;
	while (end < line.length && line[end] !== quote) end += line[end] === '\\' ? 2 : 1;
	const inside = line.slice(at + 1, end);
	const stays = /^\$?\d[\d.]*$/.test(inside) || (/^\w+$/.test(inside) && /^\s*:/.test(line.slice(end + 1, end + 20)));
	return { length: end - at + 1, kept: stays ? ` ${inside}` : '', isOpen: end >= line.length };
}

/** A line without its texts, each at its place; a quoted key and a quoted number stay. It ends where a comment starts. */
function blanked(line, { hasHashComments, isRust, hasRegex }) {
	let read = '';
	while (read.length < line.length) {
		const at = read.length;
		const c = line[at];
		if (c === '#' && hasHashComments && (at === 0 || /\s/.test(line[at - 1]))) return { read };
		if (c === '/' && !hasHashComments) {
			if (line[at + 1] === '/' && line[at - 1] !== ':') return { read };
			const skipped = line[at + 1] === '*' ? line.indexOf('*/', at + 2) + 2 - at : hasRegex && /[=:(,[!&|?]\s*$/.test(read.slice(-20)) ? (REGEX.exec(line.slice(at))?.[0].length ?? 0) : 0;
			if (line[at + 1] === '*' && skipped < 2) return { read };
			read += ' '.repeat(skipped) || c;
			continue;
		}
		const text = '"\'`'.includes(c) ? textAtQuote(line, at, isRust) : null;
		if (text?.isOpen && c === '`') return { read, isOpen: true };
		read += text ? text.kept.padEnd(text.length) : c;
	}
	return { read: read.slice(0, line.length) };
}

const opens = { '(': ')', '[': ']', '{': '}' };
const closes = new Set(Object.values(opens));

function describes({ kind, callee, said }) {
	if (kind === '[' || (kind === '(' && !DESCRIBING.test(callee))) return false;
	const own = said.join('');
	if (CALLED.test(own)) return false;
	const numbers = new Set();
	let isPriced = false;
	for (const [, key, sign, value] of own.matchAll(KEY)) {
		if (sign === '=' && kind === '{') continue;
		if (/\d/.test(value)) numbers.add(key.toLowerCase());
		isPriced ||= FEATURE.test(key) || (PRICE.test(key) && /[\d.$[{]/.test(value));
	}
	return isPriced || (numbers.has('input') && numbers.has('output'));
}

const PRICED_SIDE = /^(input|output|prompt|completion|per_\w+|\w+_per_\w+|\w+_(cost|price))$/i;

/** Whether a YAML entry gives the price of its model, side by side or in a block of its own. */
function isPricedInYaml(lines, index) {
	const indent = (line) => line.length - line.replace(/^\s*(-\s+)?/, '').length;
	const own = indent(lines[index]);
	const keyAt = (i) => /^\s*(?:-\s+)?(\w+):\s*(\S?)/.exec(lines[i] ?? '') ?? [];
	const isPrice = (i) => {
		const [, key, value] = keyAt(i);
		if (!key || !PRICE.test(key)) return false;
		return value ? /[\d.$]/.test(value) : indent(lines[i + 1] ?? '') > own && PRICED_SIDE.test(keyAt(i + 1)[1] ?? '');
	};
	/** The keys of the entry beside the model, up to the edge of the entry. */
	const beside = (step) => {
		const keys = [];
		for (let i = index + step; Math.abs(i - index) <= NEAR_LINES && lines[i] !== undefined; i += step) {
			if (!lines[i].trim() || indent(lines[i]) > own) continue;
			// A dash opens another entry of the list; the one that opens this entry is its first line.
			if (indent(lines[i]) < own || (step > 0 && /^\s*-/.test(lines[i])) || (step < 0 && /^\s*-/.test(lines[i + 1] ?? ''))) break;
			keys.push(i);
		}
		return keys;
	};
	const keys = [...beside(1), ...(/^\s*-/.test(lines[index]) ? [] : beside(-1))];
	// A prompt beside the model makes it a call, whatever price the entry also gives.
	const isCall = (i) => {
		const [, key, value] = keyAt(i);
		return Boolean(key) && CALLED.test(`${key}:`) && !/^[\d.$]/.test(value ?? '');
	};
	if (keys.some(isCall)) return false;
	return keys.some(isPrice);
}

function say(entry, read, line, from, to) {
	entry?.said.push(read.slice(from, to));
	entry?.written.push(line.slice(from, to));
}

/** How a file writes its texts and comments. */
const writingOf = (path) => ({ hasHashComments: HASH_COMMENTS.test(path), isRust: /\.rs$/.test(path), hasRegex: /\.([cm]?[jt]s|[jt]sx|vue|svelte|astro)$/.test(path), hasRawTexts: /\.go$/.test(path) });

/**
 * The innermost bracket around each place of a file: what it says at its own level, and whether it describes a model.
 * Only a bracket closed by its own kind, not far below, is trusted: one missed in a text would swallow the code after it.
 */
export function entriesOf(path, lines) {
	const writing = writingOf(path);
	const starts = [];
	const events = [];
	let top = null;
	let isRaw = false;
	const readLine = (line, index) => {
		const { read, isOpen } = blanked(line, writing);
		let from = 0;
		for (let i = 0; i < read.length; i += 1) {
			const isOpening = opens[read[i]] !== undefined;
			if (!isOpening && !closes.has(read[i])) continue;
			say(top, read, line, from, isOpening ? i + 1 : i);
			if (isOpening) top = { kind: read[i], callee: /\w*$/.exec(read.slice(Math.max(0, i - 80), i))[0], said: [], written: [], parent: top, index };
			else if (top && opens[top.kind] === read[i]) {
				top.isWhole = index - top.index <= NEAR_LINES;
				top = top.parent;
			} else top = null;
			events[index].push({ column: i, top });
			from = i + 1;
		}
		say(top, read, line, from, read.length);
		top?.said.push('\n');
		return isOpen;
	};
	for (const [index, line] of lines.entries()) {
		starts.push(top);
		events.push([]);
		const marks = writing.hasRawTexts && isRaw ? line.split('`').length - 1 : 0;
		if (isRaw && !marks) continue;
		const isOpen = isRaw ? marks % 2 === 0 : line.length <= LINE_MAX && readLine(line, index);
		isRaw = Boolean(isOpen) && writing.hasRawTexts;
		// What follows a text of several lines, or a line too long to read, is not known to be in the same bracket.
		if (isOpen || line.length > LINE_MAX || (line.match(/"""|'''/g)?.length ?? 0) % 2) top = null;
	}
	const innermost = (index, column) => events[index].findLast((event) => event.column < column)?.top ?? (events[index][0]?.column < column ? null : starts[index]);
	const entryAt = (index, column) => {
		const entry = innermost(index, column);
		return entry?.isWhole ? entry : null;
	};
	const known = new Map();
	return {
		isDescribed(index, column) {
			if (YAML.test(path)) return isPricedInYaml(lines, index);
			const entry = entryAt(index, column);
			if (!entry) return false;
			if (!known.has(entry)) known.set(entry, describes(entry));
			return known.get(entry);
		},
		/** The name of the function whose call holds a place, or nothing. */
		calleeAt(index, column) {
			const entry = entryAt(index, column);
			return entry?.kind === '(' ? entry.callee : '';
		},
		/** What the object, the call or the block that holds a place says at its own level, as it is written. */
		textAt(index, column) {
			const entry = entryAt(index, column);
			return entry ? (entry.text ??= entry.written.join(' ')) : '';
		}
	};
}
