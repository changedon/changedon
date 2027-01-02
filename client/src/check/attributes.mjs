// Finds the marks written on an element: <b data-changedon="<reference>">12.71</b>. The same one is read in the file and in the page online,
// and it names one number of a sentence, which a comment cannot do.
import { extensionOf, withoutSamples } from './marks.mjs';

const ATTRIBUTE = /<([a-z][\w-]*)\b[^<>]*?\sdata-changedon\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')[^<>]*>/gi;
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** What a browser does not show as text: a mark found there marks nothing. */
const UNSEEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi;

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

/** Where the element opened by a tag ends: the start of its closing tag, or -1 when it is not closed. */
function closeOf(text, name, from) {
	const tags = new RegExp(`<(/?)${name}\\b[^<>]*>`, 'gi');
	tags.lastIndex = from;
	let depth = 1;
	for (let tag = tags.exec(text); tag; tag = tags.exec(text)) {
		if (!tag[1] && tag[0].endsWith('/>')) continue;
		depth += tag[1] ? -1 : 1;
		if (!depth) return tag.index;
	}
	return -1;
}

/** The text of an element, tags left out, as pieces of the page. */
function textPieces(text, start, end) {
	const pieces = [];
	let from = start;
	for (const tag of text.slice(start, end).matchAll(/<[^<>]*>/g)) {
		pieces.push({ start: from, end: start + tag.index, markup: true });
		from = start + tag.index + tag[0].length;
	}
	pieces.push({ start: from, end, markup: true });
	return pieces.filter((piece) => /\S/.test(text.slice(piece.start, piece.end)));
}

/** The marks written as an attribute: data-changedon="<reference>" on the element that holds the value; `read` is the same text, at the same length, without what holds no mark. */
export function attributeMarks(text, read = text) {
	const seen = read.replace(UNSEEN, (part) => part.replace(/[^\n]/g, ' '));
	return [...seen.matchAll(ATTRIBUTE)].map((tag) => {
		const [opening, name] = tag;
		const mark = { reference: (tag[2] ?? tag[3]).trim(), line: lineAt(text, tag.index) };
		if (VOID.has(name.toLowerCase()) || opening.endsWith('/>')) return { ...mark, reason: 'the marked element holds no text' };
		const start = tag.index + opening.length;
		const end = closeOf(seen, name, start);
		if (end < 0) return { ...mark, reason: 'the marked element is not closed' };
		return { ...mark, pieces: textPieces(seen, start, end) };
	});
}

const MARKUP = new Set(['html', 'htm', 'md', 'svelte', 'astro', 'vue']);
const TEMPLATE = new Set(['svelte', 'astro', 'vue']);

/**
 * The marked elements of a file of the repository. Two are left to the page online: one whose text comes from the code,
 * such as {RATE}, and one written in a sample of Markdown.
 */
export function attributeMarksIn(path, text) {
	const type = extensionOf(path);
	if (!MARKUP.has(type) || !text.includes('data-changedon')) return [];
	const marks = attributeMarks(text, type === 'md' ? withoutSamples(text) : text);
	return TEMPLATE.has(type) ? marks.filter(({ pieces = [] }) => !pieces.some(({ start, end }) => text.slice(start, end).includes('{'))) : marks;
}
