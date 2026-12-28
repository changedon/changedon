// What an issue, a branch and a commit share on every platform: how a fact told once is recognised on the next run.
import { createHash } from 'node:crypto';
import { whenOf } from './period.mjs';

export const LABEL = 'changedon';
/** Where the branches of the corrections live. */
export const PREFIX = 'changedon/';

const slug = (text) => text.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[.-]+|[.-]+$|\.lock$/g, '');
/** A readable name for a branch; what it loses comes back as a short digest, so that two references never share one. */
export function homeOf(reference) {
	const name = reference.split('/').map(slug).filter(Boolean).join('/');
	return `${PREFIX}${name === reference ? name : `${name}-${createHash('sha256').update(reference).digest('hex').slice(0, 8)}`}/`;
}
/** One branch per reference and value; a list has the digest of its version for a value. */
export const branchOf = ({ fact, new: value, version }) => `${homeOf(fact)}${version ?? value}`;

/** The start of the messages written by messageOf: any other means that someone worked on the branch. */
export const OWN_MESSAGE = /^chore: (?:set|update) /;
export const messageOf = (change) => (change.version ? `chore: update ${change.fact} (${change.new})` : `chore: set ${change.fact} to ${change.new}`);

export const markOf = (fact) => `<!-- changedon:${fact} -->`;
export const whenMark = (finding) => `<!-- ends ${whenOf(finding)} -->`;
/** When an issue says the end is: read in its mark, or in the title of the older ones; null when it was rewritten. */
export const toldWhen = ({ title, body }) => /<!-- ends ((?:on|in) [^>]+) -->/.exec(body ?? '')?.[1] ?? / ((?:on|in) \d{4}-\d{2}-\d{2})$/.exec(title)?.[1] ?? null;
