// The findings in SARIF 2.1.0, the format code scanning tools read.
import { createHash } from 'node:crypto';
import { titleOf } from './finding.mjs';

const RULES = [
	{ id: 'outdated-value', name: 'OutdatedValue', shortDescription: { text: 'A marked public value or list is no longer the one its publisher gives' } },
	{ id: 'end-of-support', name: 'EndOfSupport', shortDescription: { text: 'An AI model or a version the code names has an end date' } },
	{ id: 'price-rise', name: 'PriceRise', shortDescription: { text: 'An AI model the code calls costs more' } }
].map((rule) => ({ ...rule, fullDescription: rule.shortDescription, help: { text: 'Each finding gives the old, the new, the day, the publisher and a proof page. What is read and how to mark a value: https://github.com/changedon/changedon/blob/main/docs/action.md' }, helpUri: 'https://github.com/changedon/changedon/blob/main/docs/action.md', defaultConfiguration: { level: 'warning' } }));

const ruleOf = ({ ends, gesture }) => (ends ? 'end-of-support' : gesture === 'pull request' ? 'outdated-value' : 'price-rise');
/** The same finding keeps its fingerprint when the line moves. */
const fingerprintOf = ({ fact }, { path, old }) => createHash('sha256').update(JSON.stringify([fact, path, old ?? ''])).digest('hex');
/** A path as a URI reference: each part encoded, the slashes kept. */
const uriOf = (path) => path.split('/').map(encodeURIComponent).join('/');

const messageOf = (finding) => [`${titleOf(finding)} (${finding.publisher}).`, `Read at ${finding.page}`, finding.proof && `Proof of the version read: ${finding.proof}`].filter(Boolean).join('\n');

/** One result per place, a future change as a note. */
export function sarifOf({ findings }, version) {
	const results = findings.flatMap((finding) =>
		finding.places.map((place) => ({
			ruleId: ruleOf(finding),
			ruleIndex: RULES.findIndex((rule) => rule.id === ruleOf(finding)),
			level: finding.announced ? 'note' : 'warning',
			message: { text: messageOf(finding) },
			locations: [{ physicalLocation: { artifactLocation: { uri: uriOf(place.path), uriBaseId: '%SRCROOT%' }, region: { startLine: place.line, startColumn: 1, endLine: place.line } } }],
			partialFingerprints: { primaryLocationLineHash: fingerprintOf(finding, place) }
		}))
	);
	return {
		$schema: 'https://json.schemastore.org/sarif-2.1.0.json',
		version: '2.1.0',
		runs: [{ tool: { driver: { name: 'changedon', semanticVersion: version, informationUri: 'https://github.com/changedon/changedon', rules: RULES } }, columnKind: 'utf16CodeUnits', results }]
	};
}
