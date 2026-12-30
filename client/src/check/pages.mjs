// Reads the pages given by their address and compares the values marked in them with the ones in force.
// A page is told, never written: nothing says which file holds its number.
import { ISSUE } from './finding.mjs';
import { changesOfMarks } from './marked.mjs';
import { marksIn } from './marks.mjs';

export const PAGES_MAX = 10;
const BYTES_MAX = 2_000_000;
const ANSWER_MAX_MS = 30_000;
const ATTRIBUTE = /<([a-z][\w-]*)\b[^<>]*?\sdata-changedon\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')[^<>]*>/gi;
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** What a browser does not show as text: a mark found there marks nothing. */
const UNSEEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi;

/** The addresses asked, each once; throws on one that is not a public https page. */
export function pagesOf(written) {
	const addresses = String(written ?? '').split(/[\s,]+/).filter(Boolean).map((address) => {
		const url = URL.canParse(address) ? new URL(address) : null;
		if (url?.protocol !== 'https:' || url.username || url.password) throw new Error(`url must be the https address of a public page: ${address.slice(0, 80)}`);
		url.hash = '';
		return url.href;
	});
	const pages = [...new Set(addresses)];
	if (pages.length > PAGES_MAX) throw new Error(`${pages.length} pages: ${PAGES_MAX} at most in one step`);
	return pages;
}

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

/** The marks written as an attribute: data-changedon="<reference>" on the element that holds the value. */
export function attributeMarks(text) {
	const seen = text.replace(UNSEEN, (part) => part.replace(/[^\n]/g, ' '));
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

/** Every mark of a page: the comments, read as in a file of the repository, and the attributes. */
export const marksOfPage = (address, text) => [...marksIn('page.html', text), ...attributeMarks(text)].map((mark) => ({ ...mark, path: address, text }));

/** The text of a page; throws with the reason when it cannot be read. */
async function textOf(address, { fetch: send, userAgent }) {
	const response = await send(address, { headers: { accept: 'text/html', 'user-agent': userAgent }, redirect: 'follow', signal: AbortSignal.timeout(ANSWER_MAX_MS) });
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const text = await response.text();
	if (text.length > BYTES_MAX) throw new Error(`more than ${BYTES_MAX} characters`);
	return text;
}

/** A change as a page tells it: the places are addresses, and nobody but a person can correct them. */
const toldOf = ({ places, version, source, ...change }) => ({ ...change, gesture: ISSUE, places: places.map(({ edit, isSince, ...place }) => place) });

/**
 * The marked values of the pages: { findings, aside, right, marks, unread }.
 * `unread` lists what could not be compared today, a page or the answer of changedon.com: nothing is said of it, neither right nor wrong.
 */
export async function readPages(addresses, reader, { fetch: send = fetch, userAgent }) {
	const marks = [];
	const unread = [];
	for (const address of addresses) {
		try {
			const found = marksOfPage(address, await textOf(address, { fetch: send, userAgent }));
			if (found.length) marks.push(...found);
			else unread.push(`${address}: no mark in the page, neither data-changedon="<reference>" nor <!-- changedon: <reference> -->`);
		} catch (error) {
			unread.push(`${address} not read: ${error.message}`);
		}
	}
	const judged = await changesOfMarks(marks, reader);
	if (judged.unread) unread.push(`${judged.unread} marked value${judged.unread === 1 ? '' : 's'} of the pages not verified today: changedon.com did not answer`);
	return { findings: judged.changes.map(toldOf), aside: judged.aside, right: judged.right, marks: marks.length, unread };
}
