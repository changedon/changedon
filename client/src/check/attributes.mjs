// Finds the marks written on an element: <b data-changedon="<reference>">12.71</b>. The same one is read in the file and in the page online,
// and it names one number of a sentence, which a comment cannot do.
import { extensionOf, withoutSamples } from './marks.mjs';

// The other attributes may hold a ">", in quotes or in the arrow of a function; none holds a "<", which keeps the reading linear.
const OTHERS = /(?:=>|[^<>"']|"[^"<]*"|'[^'<]*')*/.source;
const ATTRIBUTE = new RegExp(`<([a-z][\\w-]*)(?![\\w-])${OTHERS}?\\sdata-changedon\\s*=\\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\\s"'<>=\`{}]+?)(?=\\s|/?>))${OTHERS}>`, 'gi');
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** What a browser does not show as text: a mark found there marks nothing. */
const UNSEEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi;
/** In a Vue file, the whole page is in a <template>. */
const UNSEEN_IN_VUE = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi;

/** The rest of a number against the marked element: "<b>3</b>,75", or its decimals in an element of their own. */
const CUT_BEFORE = /\d[.,]?$/;
const CUT_AFTER = /^<\/[^<>]*>(?:\d|(?:<[^<>]*>|\s)*(?:[.,]|&#44;|&comma;)\d)/;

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
export function attributeMarks(text, read = text, unseen = UNSEEN) {
	const seen = read.replace(unseen, (part) => part.replace(/[^\n]/g, ' '));
	return [...seen.matchAll(ATTRIBUTE)].map((tag) => {
		const [opening, name] = tag;
		const mark = { reference: (tag[2] ?? tag[3] ?? tag[4]).trim(), line: lineAt(text, tag.index) };
		if (VOID.has(name.toLowerCase()) || opening.endsWith('/>')) return { ...mark, reason: 'the marked element holds no text' };
		const start = tag.index + opening.length;
		const end = closeOf(seen, name, start);
		if (end < 0) return { ...mark, reason: 'the marked element is not closed' };
		if (CUT_BEFORE.test(seen.slice(0, tag.index)) || CUT_AFTER.test(seen.slice(end))) return { ...mark, reason: 'the marked element holds a part of a number only' };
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
	const marks = attributeMarks(text, type === 'md' ? withoutSamples(text) : text, type === 'vue' ? UNSEEN_IN_VUE : UNSEEN);
	return TEMPLATE.has(type) ? marks.filter(({ pieces = [] }) => !pieces.some(({ start, end }) => text.slice(start, end).includes('{'))) : marks;
}
