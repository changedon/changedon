// Reads the public facts written in a repository and compares them with what their publishers say today.
// It calls changedon.com and no code hosting platform; the GitHub action and the command "changedon check" are built on it.
import { skippedCounts, trackedFiles } from './files.mjs';
import { plural } from './finding.mjs';
import { changesOfLists, isListMark } from './lists.mjs';
import { changesOfMarks, marksOf, mayHoldMarks } from './marked.mjs';
import { officialReader } from './official.mjs';
import { datedUses, daysTo, findingOf } from './uses.mjs';

export const WITHIN_DEFAULT = 180;
export const WITHIN_MAX = 730;

/** How many days ahead to look, from what the user wrote; throws on anything but a whole number in the bounds. */
export function withinOf(written) {
	const within = Number(String(written ?? '').trim() || WITHIN_DEFAULT);
	if (!Number.isInteger(within) || within < 0 || within > WITHIN_MAX) throw new Error(`within must be a whole number from 0 to ${WITHIN_MAX}`);
	return within;
}

/** The marked values and lists: { changes, reviews, aside, read, right, unread, reader }, each place of a change with the edit that corrects it; `reader` answers again without asking twice. */
export async function readMarked(files, { fetch: send, now, userAgent }) {
	const today = now.toISOString().slice(0, 10);
	const reader = officialReader({ fetch: send, userAgent, today });
	const values = await changesOfMarks(marksOf(files).filter((mark) => !isListMark(mark)), reader);
	const lists = await changesOfLists(files, { fetch: send, userAgent, today });
	return { changes: [...values.changes, ...lists.changes], reviews: values.reviews, aside: [...values.aside, ...lists.aside], read: [...values.read, ...lists.read], right: values.right + lists.right, unread: values.unread + lists.unread, reader };
}

/** The facts known by their name: the findings within the days asked, those further ahead, what is left aside, `unused`, the dated ones no file read holds, and `unread`, the lists of versions that could not be read. */
export async function readNamed(files, within, { fetch: send, now, userAgent }) {
	const today = now.toISOString().slice(0, 10);
	const { found, aside, dated, unread } = await datedUses(files, today, { fetch: send, userAgent });
	const held = new Set([...found, ...aside].map(({ key }) => key));
	return {
		unread,
		unused: new Set([...dated].filter((key) => !held.has(key))),
		findings: found.filter((use) => use.days <= within).map(findingOf),
		far: found.filter((use) => use.days > within).map(findingOf),
		aside: aside.filter((a) => daysTo(a.date, today) <= within).map(({ id, path, line, reason }) => ({ fact: id, path, line, reason }))
	};
}

/** The findings as they are told: without the edits, which only a pull request needs. */
export const findingsOf = (changes) => changes.map(({ places, version, source, ...change }) => ({ ...change, places: places.map(({ edit, isSince, ...place }) => place) }));

/** What to say when marks could not be compared today. */
export const unreadOf = ({ unread }) => `${plural(unread, 'marked fact')} not read today, the summary says why`;

/** Reads a repository once: the marked changes with their edits, the named facts, the files, and what could not be read. */
export async function readRepository({ root, within = WITHIN_DEFAULT, ignore = [] }, { fetch: send = fetch, now = new Date(), userAgent }) {
	const options = { fetch: send, now, userAgent };
	const skipped = new Map();
	const named = trackedFiles(root, ignore, undefined, skipped);
	const markable = trackedFiles(root, ignore, mayHoldMarks, skipped);
	const marked = await readMarked(markable, options);
	const errors = [];
	const facts = await readNamed(named, within, options).catch((error) => {
		errors.push(`models and versions not read: ${error.message}`);
		return { findings: [], far: [], aside: [], unread: [] };
	});
	errors.push(...facts.unread);
	if (marked.unread) errors.push(unreadOf(marked));
	// The edits are offsets in the text read above: a file to correct keeps that text, whatever happens to it later.
	const toEdit = new Set(marked.changes.flatMap(({ places }) => places.map((place) => place.path)));
	const files = markable.map((file) => (toEdit.has(file.path) ? { path: file.path, text: file.text } : file));
	return { marked, named: facts, files, filesRead: named.length, skipped: skippedCounts(skipped), within, errors };
}

/** What was read, as it is told. */
export const resultOf = ({ marked, named, filesRead, skipped, within, errors }) => ({ findings: [...findingsOf(marked.changes), ...named.findings], aside: [...marked.aside, ...named.aside], right: marked.right, filesRead, skipped, within, errors });

/** One pass over a repository. `errors` says what could not be read at changedon.com; what was read is still given. */
export const check = async (asked, options) => resultOf(await readRepository(asked, options));
