// Finds the marks "changedon: <reference>" of a file and the piece of text each one points to.

const SCRIPT = { line: '//', block: true, quotes: ['`', '"', "'"], multiline: ['`'], regex: true };
const PYTHON = { line: '#', quotes: ['"""', "'''", '"', "'"], multiline: ['"""', "'''"] };
const YAML = { line: '#', quotes: ['"', "'"], multiline: [], yaml: true };
const LANGUAGES = {
	...Object.fromEntries(['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx'].map((e) => [e, SCRIPT])),
	py: PYTHON,
	yml: YAML,
	yaml: YAML,
	html: { markup: true },
	htm: { markup: true },
	md: { markup: true, markdown: true }
};
const MAP_SUFFIX = '.changedon.json';
const MARK = /(?<![\w./-])changedon:[ \t]*([^\s,;]*)/g;
const ONLY_MARK = /^\s*changedon:[ \t]*[^\s,;]+\s*$/;
const LOOSE = /(?<![\w./-])changedon:[ \t]*[a-z0-9]+(?:-[a-z0-9]+)+/g;

export const extensionOf = (path) => /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? '';

const opensRegex = (code) => /(?:^|[(,=:[!&|?{;+\-*%~^>]|\breturn|\bcase|\btypeof)\s*$/.test(code);

/** Where the string opened at `from` ends; one that must stay on its line ends there. */
function endOfString(text, from, quote, multiline) {
	for (let i = from; i < text.length; i += 1) {
		if (text[i] === '\\') i += 1;
		else if (text.startsWith(quote, i)) return i;
		else if (text[i] === '\n' && !multiline) return i;
	}
	return text.length;
}

function endOfRegex(text, from) {
	let inClass = false;
	for (let i = from; i < text.length && text[i] !== '\n'; i += 1) {
		if (text[i] === '\\') i += 1;
		else if (text[i] === '[') inClass = true;
		else if (text[i] === ']') inClass = false;
		else if (text[i] === '/' && !inClass) return i + 1;
	}
	return -1;
}

function commentAt(text, i, language) {
	if (language.block && text.startsWith('/*', i)) {
		const close = text.indexOf('*/', i + 2);
		return close < 0 ? { inner: [i + 2, text.length], end: text.length } : { inner: [i + 2, close], end: close + 2 };
	}
	if (!text.startsWith(language.line, i) || (language.yaml && i && !/\s/.test(text[i - 1]))) return null;
	const close = text.indexOf('\n', i);
	const end = close < 0 ? text.length : close;
	return { inner: [i + language.line.length, end], end };
}

/** The pieces of a program: code, strings (what is between the quotes) and comments. */
function piecesOfCode(text, language) {
	const pieces = [];
	let from = 0;
	const code = (to) => to > from && pieces.push({ kind: 'code', start: from, end: to });
	for (let i = 0; i < text.length; ) {
		const comment = commentAt(text, i, language);
		if (comment) {
			code(i);
			pieces.push({ kind: 'comment', start: i, end: comment.end, inner: comment.inner });
			i = from = comment.end;
			continue;
		}
		const quote = language.quotes.find((q) => text.startsWith(q, i));
		if (quote && !(language.yaml && i && !/[\s[{,:]/.test(text[i - 1]))) {
			const end = endOfString(text, i + quote.length, quote, language.multiline.includes(quote));
			code(i);
			pieces.push({ kind: 'string', start: i + quote.length, end });
			i = from = Math.min(text.length, text[end] === '\n' ? end : end + quote.length);
			continue;
		}
		const end = language.regex && text[i] === '/' && opensRegex(text.slice(Math.max(0, i - 40, text.lastIndexOf('\n', i - 1) + 1), i)) ? endOfRegex(text, i + 1) : -1;
		i = end > 0 ? end : i + 1;
	}
	code(text.length);
	return pieces;
}

const blank = (part) => part.replace(/[^\n]/g, ' ');

/** A Markdown text, at the same length, without its code samples: they hold no mark. */
export const withoutSamples = (text) => text.replace(/^[ \t>]*(?:[-*+] +|\d+[.)] +)?(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\1[^\n]*$|$(?![\s\S]))/gm, blank).replace(/`[^`\n]+`/g, blank);

/** The pieces of a page: comments and the rest; the code samples of Markdown hold no mark. */
function piecesOfMarkup(text, { markdown }) {
	const read = markdown ? withoutSamples(text) : text;
	const pieces = [];
	let from = 0;
	for (const match of read.matchAll(/<!--([\s\S]*?)-->/g)) {
		pieces.push({ kind: 'markup', start: from, end: match.index });
		pieces.push({ kind: 'comment', start: match.index, end: match.index + match[0].length, inner: [match.index + 4, match.index + match[0].length - 3] });
		from = match.index + match[0].length;
	}
	pieces.push({ kind: 'markup', start: from, end: text.length });
	return { pieces, read };
}

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

function boundsOfLine(text, offset) {
	const start = text.lastIndexOf('\n', offset - 1) + 1;
	const end = text.indexOf('\n', offset);
	return [start, end < 0 ? text.length : end];
}

/** What a line holds besides its comments, cut by kind. */
const onLine = (pieces, [start, end]) => pieces.filter((p) => p.kind !== 'comment' && p.start < end && p.end > start).map((p) => ({ ...p, start: Math.max(p.start, start), end: Math.min(p.end, end) }));

/** The line a comment talks about: its own when it holds something else, or else the next one. */
function targetOf(text, pieces, comment) {
	const own = boundsOfLine(text, comment.start);
	const beside = onLine(pieces, own);
	if (beside.some((p) => p.kind === 'string' || /[^\s{}]/.test(text.slice(p.start, p.end)))) return { bounds: own, pieces: beside };
	if (!ONLY_MARK.test(text.slice(...comment.inner))) return { bounds: own, reason: 'a mark on its own line is alone in its comment' };
	const after = boundsOfLine(text, comment.end)[1] + 1;
	if (after > text.length) return { bounds: own, pieces: [] };
	const next = boundsOfLine(text, after);
	return { bounds: next, pieces: onLine(pieces, next) };
}

/** YAML: a plain scalar that is only a number is a number; any other text is read as text. */
function pieceKinds(text, piece, language) {
	if (language.markup) return { markup: true };
	if (piece.kind === 'string') return { code: !language.yaml };
	return { code: !language.yaml, literal: !language.yaml || /^\s*(?:- +)*(?:[^:#]*:\s+)?-?[\d_]+(?:\.\d+)?\s*$/.test(text.slice(piece.start, piece.end)) };
}

/** The marks of a file: { reference, line, pieces } or { reference, line, reason }. */
export function marksIn(path, text) {
	const language = LANGUAGES[extensionOf(path)];
	const loose = [...text.matchAll(LOOSE)];
	if (!language) return loose.map((m) => ({ reference: m[0].slice(10).trim(), line: lineAt(text, m.index), reason: 'a mark in a comment is not read in this type of file' }));
	if (!text.includes('changedon:')) return [];
	const { pieces, read } = language.markup ? piecesOfMarkup(text, language) : { pieces: piecesOfCode(text, language), read: text };
	const marks = [];
	const comments = pieces.filter((p) => p.kind === 'comment');
	const targeted = new Map();
	for (const comment of comments) {
		const found = [...text.slice(...comment.inner).matchAll(MARK)];
		// The mark that closes a list points to nothing.
		for (const [, reference] of found.filter(([, name]) => name !== 'end')) {
			if (text.slice(comment.start, comment.end).includes('\n')) {
				marks.push({ reference, line: lineAt(text, comment.start), reason: 'the comment of the mark spans several lines' });
				continue;
			}
			const target = targetOf(text, pieces, comment);
			if (language.markup && !target.reason && /<[a-z/][^<>]*$/i.test(text.slice(0, target.bounds[0]))) target.reason = 'the line starts inside a tag';
			if (target.reason) {
				marks.push({ reference, line: lineAt(text, comment.start), reason: target.reason });
				continue;
			}
			const mark = { reference, line: lineAt(text, target.bounds[0]), pieces: target.pieces.map((p) => ({ start: p.start, end: p.end, ...pieceKinds(text, p, language) })) };
			targeted.set(mark.line, (targeted.get(mark.line) ?? 0) + 1);
			marks.push(mark);
		}
	}
	for (const m of read.matchAll(LOOSE)) {
		if (!comments.some((c) => m.index >= c.start && m.index < c.end)) marks.push({ reference: m[0].slice(10).trim(), line: lineAt(text, m.index), reason: 'the mark is not in a comment' });
	}
	return marks.map((mark) => (targeted.get(mark.line) > 1 && !mark.reason ? { ...mark, reason: 'several marks for the same line' } : mark));
}

export const isMap = (path) => path.endsWith(MAP_SUFFIX);
/** The JSON file a map talks about: rates.changedon.json marks the values of rates.json. */
export const mappedBy = (path) => `${path.slice(0, -MAP_SUFFIX.length)}.json`;

const TOKENS = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g;
const escaped = (key) => key.replaceAll('~', '~0').replaceAll('/', '~1');

/** Where each string and number of a JSON text is, by JSON pointer; null for a key written twice. */
export function placesInJson(text) {
	JSON.parse(text);
	const places = new Map();
	const twice = [];
	const stack = [];
	const top = () => stack.at(-1);
	const here = () => stack.map((level) => `/${escaped(String(level.key))}`).join('');
	for (const { 0: token, index } of text.matchAll(TOKENS)) {
		if (token === '{' || token === '[') {
			if (stack.length && places.has(here())) {
				places.set(here(), null);
				twice.push(`${here()}/`);
			}			else if (stack.length) places.set(here(), { branch: true });
			stack.push(token === '{' ? { key: null, waits: true } : { key: 0, list: true });
		} else if (token === '}' || token === ']') stack.pop();
		else if (token === ',') {
			if (top().list) top().key += 1;
			else top().waits = true;
		} else if (token === ':') top().waits = false;
		else if (top() && !top().list && top().waits) top().key = JSON.parse(token);
		else {
			const quoted = token.startsWith('"');
			places.set(here(), places.has(here()) ? null : { start: index + (quoted ? 1 : 0), end: index + token.length - (quoted ? 1 : 0), literal: !quoted });
		}
	}
	// Under a key written twice, a parser keeps one of the two: no value there is certain.
	for (const pointer of places.keys()) if (twice.some((start) => pointer.startsWith(start))) places.set(pointer, null);
	return places;
}

/** The marks a map gives to its JSON file. */
export function marksOfMap(map, text) {
	let entries;
	let places;
	try {
		entries = Object.entries(JSON.parse(map));
	} catch {
		return [{ reference: '', line: 1, reason: 'the map is not valid JSON' }];
	}
	try {
		places = placesInJson(text);
	} catch {
		return entries.map(([, reference]) => ({ reference: String(reference), line: 1, reason: 'the marked file is not valid JSON' }));
	}
	return entries.map(([pointer, written]) => {
		const reference = String(written);
		const place = places.get(pointer);
		if (!place || place.branch) return { reference, line: 1, reason: `${pointer} is not one value of the file` };
		return { reference, line: lineAt(text, place.start), pieces: [place], name: pointer };
	});
}
