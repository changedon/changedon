// Compares the values marked "changedon: <reference>" with the ones in force. Whatever is not certain is left as it is, with the reason.
import { attributeMarksIn } from './attributes.mjs';
import { PULL } from './finding.mjs';
import { extensionOf, isMap, mappedBy, marksIn, marksOfMap } from './marks.mjs';
import { readReference } from './official.mjs';
import { editOf, judgeDate, judgeNumber, namesOther, numbersIn } from './values.mjs';

const BINARY = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'woff', 'woff2', 'ttf', 'zip', 'gz', 'parquet', 'csv', 'lock', 'svg']);

/** The files that may hold a mark. */
export const mayHoldMarks = (path) => !BINARY.has(extensionOf(path));

/** Every mark of the repository, with the text of the file it points into. */
export function marksOf(files) {
	const byPath = new Map(files.map((f) => [f.path, f]));
	return files.flatMap((file) => {
		const { path } = file;
		const text = file.text;
		if (!isMap(path)) return [...marksIn(path, text), ...attributeMarksIn(path, text)].map((mark) => ({ ...mark, path, text }));
		const target = mappedBy(path);
		if (!byPath.has(target)) return [{ reference: '', line: 1, path, text, reason: `${target} is not in the repository` }];
		const mapped = byPath.get(target).text;
		return marksOfMap(text, mapped).map((mark) => ({ ...mark, path: target, text: mapped }));
	});
}

const shifted = (judged, piece) => (judged.edit ? { ...judged, edit: { ...judged.edit, start: judged.edit.start + piece.start, end: judged.edit.end + piece.start } } : judged);

/** The marked line with its comments left blank, so that an offset stays an offset. */
function lineOf({ text, pieces }) {
	const from = text.lastIndexOf('\n', pieces[0].start - 1) + 1;
	const close = text.indexOf('\n', pieces.at(-1).end);
	const to = close < 0 ? text.length : close;
	let line = '';
	for (const { start, end, literal, code } of pieces) {
		const quoted = code && !literal;
		line = `${line.padEnd(start - from - (quoted ? 1 : 0))}${quoted ? text[start - 1] : ''}${text.slice(start, end)}${quoted ? text.slice(end, end + 1) : ''}`;
	}
	return { from, line: line.padEnd(to - from) };
}

const VALUE_AFTER = /(?:^|(?<![=!<>+\-*/%&|^?])=|=>|:|=\{|\breturn)\s*$/;
const VALUE_BEFORE = /^\s*(?:$|[,;}]|as const\b|\/?>\s*$)/;
const NUMBER_CALL = /(?:\bnew\s+)?(?:\b\w+\.)?\b(?:Decimal|Number|Big|BigNumber|parseFloat|float)\(\s*$/;
const TERNARY = /\?(?![?.:])/;
/** Names whose number says how to show, place or repeat something. */
const SETTING_NAME = /(?:digits?|decimals?|precision|scale|places|round|dp|indent|width|height|size|cols?|rows?|columns?|span|index|count|length|version|step|page|order|priority|level|weight|limit|delay|timeout|retries|hours?|heures?|days?|jours?)$/i;
const VALUE_NAME = /(?:value|valeur|rate|taux|amount|montant|price|prix|wage|salary|salaire)$/i;
const NAME = /([\p{L}\p{N}_$-]+)["'`]?\s*(?:[:=]|=\{|=>)\s*$/u;

/** Whether the name given to the number may be the one of the reference; next to other properties, it must be. */
function isNamedForValue(before, after, reference) {
	const name = NAME.exec(before)?.[1] ?? '';
	if (SETTING_NAME.test(name)) return false;
	const hasOthers = /[,:]|=\{|=["']/.test(`${before.replace(NAME, '')}${after.replace(/^\s*[,;}\s]*$/, '')}`);
	const words = reference.split('-').filter((word) => word.length > 2);
	return !hasOthers || VALUE_NAME.test(name) || words.some((word) => name.toLowerCase().includes(word));
}

/** In a program, whether a number, or the string that holds it, is the whole value given to something. */
function isWholeValue({ from, line }, piece, number, reference) {
	const [start, end] = piece.literal ? [number.start, number.end] : [piece.start - 1, piece.end + 1];
	const lead = line.slice(0, start - from).replace(/(?:""|''|\b[rbfu]{1,2})$/i, '');
	const after = line.slice(end - from).replace(/^(?:""|'')/, '');
	const isCall = NUMBER_CALL.test(lead);
	const before = lead.replace(NUMBER_CALL, '').replace(/([\w$]+)\s*:\s*[\w.]+\s*=\s*$/, '$1 = ');
	const isInCall = before.split('(').length > before.split(')').length;
	if (isInCall || TERNARY.test(before) || !VALUE_AFTER.test(before) || !isNamedForValue(before, after, reference)) return false;
	return isCall ? /^\s*\)\s*(?:$|[,;}])/.test(after) : VALUE_BEFORE.test(after);
}

function numberOf(mark) {
	const { text, pieces } = mark;
	if (!pieces.length) return { numbers: [], unread: false };
	const line = lineOf(mark);
	const read = pieces.map((piece) => ({ piece, ...numbersIn(text.slice(piece.start, piece.end), piece) }));
	const numbers = read.flatMap(({ piece, numbers: found }) =>
		found.map((n) => {
			const number = { ...n, start: n.start + piece.start, end: n.end + piece.start };
			return { ...number, misplaced: Boolean(piece.code) && !isWholeValue(line, piece, number, mark.asked.code) };
		})
	);
	return { numbers, unread: read.some((r) => r.unread) };
}

function dateOf(mark, day) {
	if (!mark.pieces.length) return { reason: 'no date found on the marked line' };
	const start = mark.pieces[0].start;
	let text = '';
	for (const piece of mark.pieces) text = text.padEnd(piece.start - start) + mark.text.slice(piece.start, piece.end);
	return shifted(judgeDate(text, day), { start });
}

/** What one mark calls for today: { same }, { ahead }, { edit }, { reason }; `later` is the edit of the value announced. */
function judge(mark, official) {
	const { asked } = mark;
	if (asked.source) return dateOf(mark, official.day);
	if (asked.since) {
		if (official.sinceIsMinimum) return { reason: 'the publisher does not date the value in force' };
		const judged = dateOf(mark, official.since);
		if (official.next && judged.written === official.next.from) return { ahead: true };
		return { ...judged, later: official.next && judged.same ? dateOf(mark, official.next.from).edit : undefined };
	}
	if (mark.pieces.length && namesOther(`${lineOf(mark).line.replace(/&[#\w]+;|\\u[0-9a-f]{4}/gi, ' ')} ${mark.name ?? ''}`, official.unit)) return { reason: `the line names another unit than the one of the reference (${official.unit})` };
	const judged = judgeNumber(numberOf(mark), official);
	if (!judged.same || !official.next) return judged;
	const next = editOf(judged.form, judged.start, judged.end, official.next.value);
	return { same: true, later: next.edit, laterReason: next.reason };
}

const placeOf = ({ mark, edit }) => ({ path: mark.path, line: mark.line, old: mark.text.slice(edit.start, edit.end), new: edit.text, isSince: Boolean(mark.asked.since), edit });

/** A number marked twice, by a comment and on its element, is one place: written twice, it would come out wrong. */
const distinct = (places) => [...new Map(places.map((place) => [`${place.path} ${place.edit.start}`, place])).values()];

const oldOf = (places) => [...new Set(places.filter((p) => !p.isSince).map((p) => p.old))].join(', ');

/** The finding of one reference, from what its marks call for; null when every place is right. */
function changeOf(reference, official, judged) {
	const values = judged.filter((j) => !j.mark.asked.since);
	const outdated = judged.filter((j) => j.edit);
	const around = official.day ? {} : { before: official.previous ?? null, next: official.next ?? null };
	const finding = (value, from, announced, places) => ({ fact: reference, name: official.name, publisher: official.publisher, ends: false, old: oldOf(places), new: value, from, announced, ...(announced ? { before: official.value, next: null } : around), days: null, page: official.page, proof: official.proof, gesture: PULL, source: official.source, places });
	if (outdated.length) return finding(official.day ?? official.value, official.day || official.sinceIsMinimum ? null : official.since, false, distinct(outdated.map(placeOf)));
	const isSettled = values.length > 0 && judged.every((j) => j.same);
	if (!official.next || !isSettled || values.some((j) => !j.later)) return null;
	return finding(official.next.value, official.next.from, true, distinct(judged.filter((j) => j.later).map((j) => placeOf({ mark: j.mark, edit: j.later }))));
}

/** The next review its publisher dated (`what`: a decision, a release, a yearly review) while no next value is published, for marks that all hold the value in force; null otherwise. */
function reviewOf(reference, official, judged) {
	const values = judged.filter((j) => !j.mark.asked.since);
	if (!official.review || !values.length || !judged.every((j) => j.same)) return null;
	return { fact: reference, name: official.name, publisher: official.publisher, value: official.value, from: official.review.from, what: official.review.name, page: official.page, proof: official.proof, places: values.map(({ mark }) => ({ path: mark.path, line: mark.line })) };
}

/** What the marks call for: the changes, `reviews`, the next values due on a day and not published yet, and the places left as they are with the reason; `unread` counts the marks changedon.com did not answer for. */
export async function changesOfMarks(marks, reader) {
	const aside = [];
	const leave = (mark, reason) => aside.push({ fact: mark.reference, path: mark.path, line: mark.line, reason });
	const groups = new Map();
	for (const mark of marks) {
		const asked = mark.reason ? null : readReference(mark.reference);
		if (!asked) leave(mark, mark.reason ?? 'not a reference');
		else {
			const key = asked.code ?? mark.reference;
			groups.set(key, [...(groups.get(key) ?? []), { ...mark, asked }]);
		}
	}
	const changes = [];
	const reviews = [];
	const read = [];
	let right = 0;
	let unread = 0;
	for (const [reference, group] of groups) {
		const { code, source, id } = group[0].asked;
		const official = await (code ? reader.value(code) : reader.day(source, id));
		if (official.reason) {
			if (official.unread) unread += group.length;
			for (const mark of group) leave(mark, official.reason);
			continue;
		}
		read.push(reference);
		let judged = group.map((mark) => ({ mark, ...judge(mark, official) }));
		for (const j of judged) {
			if (j.reason) leave(j.mark, j.reason);
			if (j.ahead) leave(j.mark, `already holds the value announced for ${official.next.from}`);
			if (j.laterReason) leave(j.mark, `${official.next.value} is announced for ${official.next.from}: ${j.laterReason}`);
		}
		// A date of effect never moves without its value.
		if (judged.some((j) => !j.mark.asked.since && (j.reason || j.ahead))) judged = judged.filter((j) => !j.mark.asked.since);
		right += judged.filter((j) => j.same).length;
		const change = changeOf(reference, official, judged);
		if (change) changes.push(change);
		const review = change ? null : reviewOf(reference, official, judged);
		if (review) reviews.push(review);
	}
	return { changes, reviews, aside, read, right, unread };
}

/** The text with every edit written. */
export function edited(text, edits) {
	return [...edits].sort((a, b) => b.start - a.start).reduce((out, { start, end, text: written }) => out.slice(0, start) + written + out.slice(end), text);
}
