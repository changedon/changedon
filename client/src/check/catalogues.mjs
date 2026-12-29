// Tells the places that list AI models: a table of rows, constants that name them, a folder with one file per model.

/** From this many models side by side, a choice is offered and not made. */
const LISTED_FROM = 3;
const LINE_MAX = 300;
/** A row that builds an entry from the name of a model: ModelCapability("gpt-4o", ...). A capital tells a constructor from a call. */
const ROW = /^(?:new\s+)?((?:\w+\.)*[A-Z]\w*)\(\s*(?:(?:model|name|id)\w*\s*[:=]\s*)?['"`]([^'"`]+)['"`]/;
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
		if (!name || !isModel(name) || (run.length && run[0].builder !== builder)) close();
		if (name && isModel(name)) run.push({ index, builder, name });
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
		const names = line.slice(0, at).split(':')[0].toLowerCase().replaceAll('_', '').split(/\W+/);
		if (names.some((name) => parts.every((part) => name.includes(part)))) rows.push({ index, value });
	}
	return new Set(rows.map((r) => r.value)).size > 1 ? rows.map((r) => r.index) : [];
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
	return new Set([...byParent.values()].filter(isCatalogue).flatMap((entries) => [...entries.keys()]));
}
