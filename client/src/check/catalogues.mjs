// Tells the places that list AI models: a table of rows, constants that name them, a folder with one file per model.

/** From this many models side by side, a choice is offered and not made. */
const LISTED_FROM = 3;
const LINE_MAX = 300;
/** The name of what describes a model and does not call it: ModelInfo(...), ModelPricing(...). */
export const DESCRIBING = /(info|capabilit(y|ies)|specs?|pric(e|ing)|costs?|card|limits|sizes?|profile|entry|option|definition|meta(data)?)$/i;
/** A row that builds an entry from the name of a model: ModelCapability("gpt-4o", ...). */
const ROW = /^(?:new\s+)?([\w.]+)\(\s*(?:(?:model|name|id)\w*\s*[:=]\s*)?['"`]([^'"`]+)['"`]/;
const ROW_END = /\)[,;]?$/;
const COMMENT = /^(#|\/\/|\*|\/\*)/;
const HELD = /^['"`]([\w.:/-]+)['"`][,;]?(?:\s*(?:#|\/\/).*)?$/;

/** The lines of tables whose rows, one after the other, build the same thing with the names of several models. */
export function tableRows(lines, isModel) {
	const rows = [];
	let run = [];
	const close = () => {
		if (new Set(run.map((r) => r.name)).size >= LISTED_FROM) rows.push(...run.map((r) => r.index));
		run = [];
	};
	for (const [index, written] of lines.entries()) {
		const line = written.length > LINE_MAX ? '-' : written.replace(/\s(#|\/\/).*$/, '').trim();
		if (!line || COMMENT.test(line)) continue;
		const [, builder, name] = (ROW_END.test(line) && ROW.exec(line)) || [];
		const isRow = name && DESCRIBING.test(builder) && isModel(name);
		if (!isRow || (run.length && run[0].builder !== builder)) close();
		if (isRow) run.push({ index, builder, name });
	}
	close();
	return rows;
}

/** The lines of constants that only give a name to a model, when a file has several: GPT_4O = "gpt-4o". */
export function constantRows(lines, isModel) {
	const rows = [];
	for (const [index, line] of lines.entries()) {
		const at = line.length > LINE_MAX ? -1 : line.indexOf('=');
		const [, value] = (at > 0 && HELD.exec(line.slice(at + 1).trim())) || [];
		if (!value || !isModel(value)) continue;
		const parts = value.toLowerCase().split(/[^a-z0-9]+/);
		const constant = line.slice(0, at).split(':')[0].split(/\W+/).find((word) => parts.every((part) => word.toLowerCase().replaceAll('_', '').includes(part)));
		if (constant) rows.push({ index, value, constant });
	}
	// A constant the file itself passes on is a call: its name read on another line.
	const isPassedOn = (row) => lines.some((line, index) => index !== row.index && new RegExp(`\\b${row.constant}\\b`).test(line));
	const named = rows.filter((row) => !isPassedOn(row));
	return new Set(rows.map((r) => r.value)).size > 1 ? named.map((r) => r.index) : [];
}

const FAMILY = /^(?=.*\d)(chatgpt|gpt|o\d|claude|gemini|text-embedding|dall-e|whisper|tts)[\w.-]*$/i;

/** The folders and files named after a model, where at least three bear the exact name of one of `models` side by side. */
export function cataloguesIn(paths, models) {
	const byParent = new Map();
	for (const path of paths) {
		const parts = path.split('/');
		for (const [depth, part] of parts.entries()) {
			const name = depth === parts.length - 1 ? part.replace(/\.[a-z]+$/i, '') : part;
			if (!FAMILY.test(name)) continue;
			const parent = parts.slice(0, depth).join('/');
			const entries = byParent.get(parent) ?? new Map();
			byParent.set(parent, entries.set(parts.slice(0, depth + 1).join('/'), name));
		}
	}
	const isCatalogue = (entries) => new Set([...entries.values()].filter((name) => models.has(name))).size >= LISTED_FROM;
	// Only the entries named exactly after a model: an application beside them, gpt-4o-chat/, keeps its calls.
	return new Set([...byParent.values()].filter(isCatalogue).flatMap((entries) => [...entries].filter(([, name]) => models.has(name)).map(([path]) => path)));
}
