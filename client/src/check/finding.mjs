// The one shape of what the action tells: a fact written in the repository that its publisher changed, or will.
// When the publisher gives no day, from is its period (2027-10, 2027-Q1), precision names it, and days counts to until, its last day.
// before is the value the publisher gave until then, next the one it has dated for later: { value, from }.
// { fact, name, publisher, ends, old, new, before, next, from, precision, until, announced, days, page, proof, gesture, places: [{ path, line, old, new }] }
// A list has a version, the digest of its items, and new says how many were added, removed or changed.
// gesture is "pull request" when the correction is certain, "issue" when someone has to choose.

import { inWords, whenOf } from './period.mjs';

export const PULL = 'pull request';
export const ISSUE = 'issue';
export const PLACES_MAX = 20;
/** A pull request shows every place it writes, as far as GitHub takes the text. */
export const WRITTEN_MAX = 300;

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const oneLine = (text) => String(text).replace(/[\r\n]+/g, ' ');
/** A text as it is, where Markdown, a mention or a comment has no effect. */
export const code = (text) => `\`${oneLine(text).replaceAll('`', "'").replaceAll('<!--', '<! --').replaceAll('|', '\\|')}\``;
const cell = (text) => oneLine(text).replaceAll('|', '\\|');

const when = (days) => (days > 0 ? `${plural(days, 'day')} left` : days === 0 ? 'today' : `${plural(-days, 'day')} ago`);
const isPast = ({ days }) => days !== null && days < 0;
const endOf = (finding) => `${isPast(finding) ? 'ended' : 'ends'} ${whenOf(finding)}`;
/** Days are exact for a day, and said to be a count to the end of the period otherwise. */
const countOf = (finding) => (finding.precision ? `no day given by the publisher; the period ends on ${finding.until}, ${when(finding.days)}` : when(finding.days));

const only = (values) => ([...new Set(values)].length === 1 ? oneLine(values[0]) : null);

/** The title says the fact, what becomes of it, and the day. */
export function titleOf(finding) {
	const { fact, name, ends, from, announced, gesture, places } = finding;
	if (ends) return `${name} ${endOf(finding)}`;
	if (finding.version) return `${fact}: ${finding.new}`;
	const values = places.filter((p) => !p.isSince);
	const old = only(values.map((p) => p.old ?? finding.old));
	return `${gesture === PULL ? fact : name}: ${old ? `${old} to ` : ''}${only(values.map((p) => p.new ?? finding.new)) ?? finding.new}${from ? `, ${announced ? 'in force from' : 'since'} ${from}` : ''}`;
}

/** The value of the publisher before this one, and the next one when it is dated. */
const aroundOf = ({ before, next }, show = String) => [before && `before: ${show(before)}`, next && `next: ${show(next.value)} from ${next.from}`].filter(Boolean).join('; ');

const newOf = (finding, place) => place.new ?? finding.new;
const written = (value) => (value ? code(value) : 'yours to choose');

/** The title and the text of an issue or of a pull request: the same table, the same lines, whatever the fact. */
export function told(finding, today, { link = (place) => code(`${place.path}:${place.line}`), after = [], request = PULL } = {}) {
	const { fact, name, publisher, ends, from, announced, page, proof, gesture, places } = finding;
	const change = finding.version ? `changed: ${finding.new}` : null;
	const head = change ?? (ends ? `${endOf(finding)} (${countOf(finding)})` : `${announced ? 'becomes' : 'is'} ${code(finding.new)}${from ? ` ${announced ? 'from' : 'since'} ${from}` : ''}`);
	const shown = gesture === PULL ? WRITTEN_MAX : PLACES_MAX;
	const around = aroundOf(finding, code);
	const lines = [
		`**${name}** (${publisher}) ${head}${around ? `; ${around}` : ''}.`,
		'',
		'| Where | Old | New |',
		'| --- | --- | --- |',
		...places.slice(0, shown).map((p) => `| ${link(p)} | ${code(p.old ?? finding.old)} | ${written(newOf(finding, p))} |`)
	];
	if (places.length > shown) lines.push(`| ${plural(places.length - shown, 'more place')} | | |`);
	lines.push('', `Read on ${today}: ${page}`);
	if (proof) lines.push(`Proof of the version read: ${proof}`);
	lines.push('', gesture === PULL ? `Only the places marked \`changedon: ${fact}\` are changed. Closing this ${request} keeps your value: the same change is not proposed again.` : `${ends && finding.new ? 'The new one is named by the publisher. ' : ''}Closing this issue keeps your code as it is: the same change is not told again.`, ...after);
	return { title: titleOf(finding), body: lines.join('\n') };
}

const placesOf = ({ places }) => `${places.slice(0, 3).map((p) => `${p.path}:${p.line}`).join(', ')}${places.length > 3 ? `, ${places.length - 3} more` : ''}`;
const same = (values) => [...new Set(values)].join(', ');

/** The job summary: one table for every fact, then what is left as it is and why. */
export function summaryOf({ findings, aside, right, filesRead, within, withheld = 0, isPartial = false }) {
	const lines = [];
	if (findings.length) {
		lines.push('| Fact | Where | Old | New | From | Publisher | Told by |', '| --- | --- | --- | --- | --- | --- | --- |');
		for (const f of findings) {
			const news = f.places.map((p) => newOf(f, p)).filter(Boolean);
			lines.push(`| [${cell(f.name)}](${f.page}) | ${cell(placesOf(f))} | ${cell(same(f.places.map((p) => p.old ?? f.old)))} | ${cell(news.length ? same(news) : 'yours to choose')} | ${[f.from && inWords(f.from), aroundOf(f)].filter(Boolean).join('; ')} | ${cell(f.publisher)} | ${f.gesture} |`);
		}
	} else if (isPartial) {
		lines.push('Part of the facts could not be read today, and nothing is said of them. The reason is below.');
	} else {
		lines.push(`Nothing to tell: ${plural(filesRead, 'file')} read, no fact found that changed or ends in the next ${plural(within, 'day')}.`);
	}
	if (withheld) lines.push('', `Pull requests are off: ${plural(withheld, 'correction')} shown here and not opened. Set "pull-request: true" to open them.`);
	if (right) lines.push('', `Marked and up to date: ${right}.`);
	if (aside.length) {
		lines.push('', `Left as they are, nothing opened (${aside.length}):`, '');
		for (const a of aside.slice(0, PLACES_MAX)) lines.push(`- ${cell(a.fact)}, ${cell(a.path)}:${a.line}: ${cell(a.reason)}`);
		if (aside.length > PLACES_MAX) lines.push(`- and ${aside.length - PLACES_MAX} more`);
	}
	return `${lines.join('\n')}\n`;
}
