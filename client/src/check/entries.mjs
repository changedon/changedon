// Reads the brackets of a file once, to tell what stands beside a value in the same object or call. No parser: strings and comments are blanked.

const HASH_COMMENTS = /\.(py|rb|sh|bash|ya?ml|toml|tf|ps1)$/i;
const YAML = /\.ya?ml$/i;
const LINE_MAX = 2000;
const NEAR_LINES = 40;
/** The name of what describes a model, when it is built by a call: ModelInfo(...), ModelPricing(...). */
const DESCRIBING = /(info|capabilit(y|ies)|specs?|pric(e|ing)|costs?|card|limits)$/i;
const PRICE = /^(usd|costs?|pric(e|es|ing)|\w*(cost|price)_?per_?\w+|(input|output|prompt|completion|cached)_?\w*(cost|price))$/i;
/** What only a description of a model says, never the options of a call. */
const FEATURE = /^(supports(_|[A-Z])\w*|supported_?([Pp]arameters|[Ff]eatures|[Mm]ethods|[Mm]odalities)|knowledge_?[Cc]ut_?[Oo]ff)$/;
const KEY = /(?<![\w-])([A-Za-z_]\w*)\s*([:=])\s*(\S?)/g;

/** A line without its texts, each at its place; a quoted key and a quoted number stay. It ends where a comment starts. */
function blanked(line, hasHashComments, isRust) {
	let read = '';
	for (let i = 0; i < line.length; i += 1) {
		const c = line[i];
		const isComment = c === '#' ? hasHashComments && (i === 0 || /\s/.test(line[i - 1])) : c === '/' && line[i + 1] === '/' && line[i - 1] !== ':';
		if (isComment) return read;
		if (c !== '"' && c !== '`' && (c !== "'" || isRust)) {
			read += c;
			continue;
		}
		let end = i + 1;
		while (end < line.length && line[end] !== c) end += line[end] === '\\' ? 2 : 1;
		const inside = line.slice(i + 1, end);
		const stays = /^\$?\d[\d.]*$/.test(inside) || (/^\w+$/.test(inside) && line.slice(end + 1).trimStart().startsWith(':'));
		read += ` ${stays ? inside : ' '.repeat(inside.length)} `;
		i = end;
	}
	return read.slice(0, line.length);
}

const opens = { '(': ')', '[': ']', '{': '}' };
const closes = new Set(Object.values(opens));

function describes({ kind, callee, said }) {
	if (kind === '[' || (kind === '(' && !DESCRIBING.test(callee))) return false;
	for (const [, key, sign, value] of said.join('').matchAll(KEY)) {
		if (sign === '=' && kind === '{') continue;
		if (FEATURE.test(key) || (PRICE.test(key) && /[\d.$[{]/.test(value))) return true;
	}
	return false;
}

/** Whether a YAML entry gives the price of its model: a number, or a block of its own. */
function isPricedInYaml(lines, index) {
	const indent = (line) => line.length - line.replace(/^\s*(-\s+)?/, '').length;
	const own = indent(lines[index]);
	const beside = (step) => {
		for (let i = index + step; Math.abs(i - index) <= NEAR_LINES && lines[i] !== undefined; i += step) {
			if (!lines[i].trim() || indent(lines[i]) > own) continue;
			// A dash opens another entry of the list; the one that opens this entry is its first line.
			if (indent(lines[i]) < own || (step > 0 && /^\s*-/.test(lines[i])) || (step < 0 && /^\s*-/.test(lines[i + 1] ?? ''))) return false;
			const [, key, value] = /^\s*(?:-\s+)?(\w+):\s*(\S?)/.exec(lines[i]) ?? [];
			if (key && PRICE.test(key) && /^[\d.$]?$/.test(value)) return true;
		}
		return false;
	};
	return beside(1) || (!/^\s*-/.test(lines[index]) && beside(-1));
}

function say(entry, read, line, from, to) {
	entry?.said.push(read.slice(from, to));
	entry?.written.push(line.slice(from, to));
}

/** The innermost bracket around each place of a file: what it says at its own level, and whether it describes a model. */
export function entriesOf(path, lines) {
	const starts = [];
	const events = [];
	let top = null;
	for (const line of lines) {
		starts.push(top);
		const own = [];
		events.push(own);
		if (line.length > LINE_MAX) continue;
		const read = blanked(line, HASH_COMMENTS.test(path), /\.rs$/.test(path));
		let from = 0;
		for (let i = 0; i < read.length; i += 1) {
			const isOpening = opens[read[i]] !== undefined;
			if (!isOpening && !closes.has(read[i])) continue;
			say(top, read, line, from, isOpening ? i + 1 : i);
			if (top && !isOpening) top = top.parent;
			else if (isOpening) top = { kind: read[i], callee: /\w*$/.exec(read.slice(Math.max(0, i - 80), i))[0], said: [], written: [], parent: top };
			own.push({ column: i, top });
			from = i + 1;
		}
		say(top, read, line, from, read.length);
		top?.said.push('\n');
	}
	const entryAt = (index, column) => events[index].findLast((event) => event.column < column)?.top ?? (events[index][0]?.column < column ? null : starts[index]);
	const known = new Map();
	return {
		isDescribed(index, column) {
			if (YAML.test(path)) return isPricedInYaml(lines, index);
			const entry = entryAt(index, column);
			if (!entry) return false;
			if (!known.has(entry)) known.set(entry, describes(entry));
			return known.get(entry);
		},
		/** What the object, the call or the block that holds a place says at its own level, as it is written. */
		textAt: (index, column) => entryAt(index, column)?.written.join(' ') ?? ''
	};
}
