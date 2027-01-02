// The last part of an issue or a pull request: what to do and how to check it, for the person or the coding agent who takes it.
import { code, PLACES_MAX } from '../client/src/check/finding.mjs';

const TITLE = '**To fix it, by hand or with a coding agent**';
/** A name that is safe in a command to copy: it comes from a publisher. */
const PLAIN = /^[\w][\w.:/-]*$/;
const command = (rest) => `\`npx -y changedon ${rest}\``;
/** The latest version by name: npx keeps the one it has, and an older one knows fewer facts. */
const CHECK = '`npx -y changedon@latest check`';

const placesOf = ({ places }) => `${places.slice(0, PLACES_MAX).map(({ path, line }) => code(`${path}:${line}`)).join(', ')}${places.length > PLACES_MAX ? ` and every other place that ${CHECK} lists` : ''}`;

/** The steps of an issue; none for a price that rose, which nothing in the code corrects. */
export function stepsOf(finding) {
	if (!finding.ends) return [];
	const { fact, name, new: replacement } = finding;
	const source = fact.split('/')[0];
	const isRelease = source.startsWith('fin-support-') && PLAIN.test(source);
	const steps = replacement
		? [`Write ${code(replacement)}, the replacement the publisher names, in place of ${code(name)}: ${placesOf(finding)}. Another choice is yours to make.`, `Compare the parameters your code sends with the documentation of ${code(replacement)} at its publisher: they can differ.`]
		: [`Choose what replaces ${code(name)}${isRelease ? `. The versions still supported: ${command(`get_source_rows source=${source} column=isEol value=false`)}` : ', at its publisher'}.`, `Write it: ${placesOf(finding)}.`];
	return ['', TITLE, '', ...[...steps, `Run the tests, then ${CHECK}: with no warning, it no longer lists ${code(name)}.`].map((step, index) => `${index + 1}. ${step}`)];
}

/** How to check the value a pull request writes. */
export function proofOf({ fact, new: value, from, announced, version }) {
	const isValue = !version && !/[:/]/.test(fact) && [fact, value, ...(announced ? [from] : [])].every((part) => PLAIN.test(part));
	return ['', isValue ? `To check it: ${command(`check_reference_value reference=${fact} value=${value}${announced ? ` date=${from}` : ''}`)} answers \`"matches": true\`.` : `To check it: on this branch, ${CHECK} no longer lists ${code(fact)}.`];
}

/** A new issue at ChangedOn that names the public reference and the value told, never the repository. */
export const reportOf = (change) => `https://github.com/changedon/changedon/issues/new?title=${encodeURIComponent(`Wrong value: ${change.fact}, ${change.new}`)}`;
