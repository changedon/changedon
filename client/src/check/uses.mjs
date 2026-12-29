// Tells which AI models, runtimes, images, databases and frameworks the files use have an end date, or cost more.
import { ListUnread, modelDates, rangeDates, runtimeDates } from './calendar.mjs';
import { cataloguesIn } from './catalogues.mjs';
import { ISSUE } from './finding.mjs';
import { frameworksIn } from './frameworks.mjs';
import { imagesIn } from './images.mjs';
import { priceRises, sidesOf } from './prices.mjs';
import { modelsIn, runtimesIn } from './references.mjs';

const DAY_MS = 86_400_000;

export const daysTo = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);

/** What the files use that has a date, soonest first, what was left aside with the reason, `dated`, the key of all that has a date in the lists read, and `unread`, why a list of versions could not be read. */
export async function datedUses(files, today, options) {
	const models = await modelDates(today, options);
	const prices = await priceRises(today, options);
	const uses = [];
	const aside = [];
	const dated = new Set([...models.values()].map((element) => element.key));
	const unread = [];
	const orUnread = (error) => {
		if (!(error instanceof ListUnread)) throw error;
		unread.push(`versions not read: ${error.message}`);
		return null;
	};
	const runtimes = [];
	const ranges = [];
	const catalogues = cataloguesIn(files.map((file) => file.path), models);
	for (const { path: file, text } of files) {
		const read = modelsIn(file, text, models, catalogues);
		uses.push(...read.used.map(({ element, line }) => ({ element, path: file, line })));
		uses.push(...modelsIn(file, text, prices, catalogues).used.map(({ element, line }) => ({ element, path: file, line })));
		aside.push(...read.aside.map(({ id, element, reason, line }) => ({ id, key: element.key, date: element.date, path: file, line, reason })));
		runtimes.push(...runtimesIn(file, text));
		ranges.push(...imagesIn(file, text), ...frameworksIn(file, text));
	}
	for (const product of new Set(runtimes.map((r) => r.product))) {
		const dates = await runtimeDates(product, options).catch(orUnread);
		if (!dates) continue;
		for (const { key } of dates.values()) dated.add(key);
		for (const { cycle, path: file, line } of runtimes.filter((r) => r.product === product)) {
			if (dates.has(cycle)) uses.push({ element: dates.get(cycle), path: file, line });
		}
	}
	for (const product of new Set(ranges.map((r) => r.product))) {
		const elementOf = await rangeDates(product, options).catch(orUnread);
		if (!elementOf) continue;
		for (const key of elementOf.dated) dated.add(key);
		for (const { range, path: file, line } of ranges.filter((r) => r.product === product)) {
			const element = elementOf(range, today);
			if (element) uses.push({ element, path: file, line });
		}
	}
	const found = new Map();
	for (const { element, path: file, line } of uses) {
		if (!found.has(element.key)) found.set(element.key, { ...element, days: daysTo(element.date, today), places: [] });
		found.get(element.key).places.push({ path: file, line });
	}
	return { found: [...found.values()].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key)), aside, dated, unread };
}

/** The finding of one use: what the code names ends that day, or costs more since. Someone has to choose. */
export function findingOf({ key, name, publisher, date, period, days, moves, replacement, page, proof, places }) {
	const change = moves ? { ends: false, old: sidesOf(moves, 'before'), new: sidesOf(moves, 'after') } : { ends: true, old: name, new: replacement };
	return { fact: key, name, publisher, ...change, from: date, ...(period && { ...period, until: date }), announced: days > 0, days, page, proof, gesture: ISSUE, places };
}
