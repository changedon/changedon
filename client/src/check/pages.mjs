// Reads the pages given by their address and compares the values marked in them with the ones in force.
// A page is told, never written: nothing says which file holds its number.
import { attributeMarks } from './attributes.mjs';
import { ISSUE } from './finding.mjs';
import { changesOfMarks } from './marked.mjs';
import { marksIn } from './marks.mjs';

export const PAGES_MAX = 10;
const BYTES_MAX = 2_000_000;
const ANSWER_MAX_MS = 30_000;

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
