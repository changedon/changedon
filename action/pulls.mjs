// What the pull request of one value and the one of several share: the files they write, their commit, their draft.
import { createHash } from 'node:crypto';
import { STATE_PAUSE_MS, STATE_TRIES } from './automerge.mjs';
import { edited } from '../client/src/check/marked.mjs';
import { LABEL } from '../client/src/check/telling.mjs';

export const waits = (from) => `Announced, not in force yet: this stays a draft until ${from}. Do not merge it before that day.`;

/** A draft the action opened to wait for a day; any other draft was made by someone, to stop it. */
export const WAITING = /^Announced, not in force yet: .*$/m;
export const isWaiting = (pull) => pull.draft && WAITING.test(pull.body ?? '');

const READY_QUERY = 'mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } } }';

/** Takes a pull request out of draft. */
export const markReady = (pull, github) => github('/graphql', { query: READY_QUERY, variables: { id: pull.node_id } });

const SAME_CHANGE_DAYS = 31;
/** Whether two days are those of one change: a value that comes back months later is a new one. */
export const isSameTime = (day, other) => Math.abs(Date.parse(day) - Date.parse(other)) <= SAME_CHANGE_DAYS * 86_400_000;

/** Whether a closed pull request already told this change: a value that comes back months later is a new one. */
export function isSameChange(pull, { from }) {
	const told = toldDay(pull);
	return !told || !from || isSameTime(from, told);
}

/** The day a pull request of one value tells. */
export const toldDay = (pull) => /<!-- from (\d{4}-\d{2}-\d{2}) -->/.exec(pull.body ?? '')?.[1];

/** Closes a pull request and says why. */
export async function close(pull, why, github) {
	await github(`/issues/${pull.number}/comments`, { body: why });
	await github(`/pulls/${pull.number}`, { state: 'closed' }, 'PATCH');
}

/** Whether a pull request conflicts; GitHub works it out after the first question, so it is asked again. */
export async function isConflicting(number, { github, wait }) {
	for (let tries = 1; ; tries += 1) {
		const { mergeable_state: state } = await github(`/pulls/${number}`);
		if (state !== 'unknown' || tries === STATE_TRIES) return state === 'dirty';
		await wait(STATE_PAUSE_MS);
	}
}

/** The tree entries of the places to write; throws when the file on disk is not the one committed. */
function entriesOf(places, files, git) {
	return [...new Set(places.map((p) => p.path))].map((path) => {
		const { text } = files.find((f) => f.path === path);
		if (git('cat-file', 'blob', `HEAD:${path}`) !== text || text.includes('\uFFFD')) throw new Error(`${path} on disk is not the committed file, or is not UTF-8`);
		return { path, mode: git('ls-files', '-s', '--', path).slice(0, 6), type: 'blob', content: edited(text, places.filter((p) => p.path === path).map((p) => p.edit)) };
	});
}

/** Writes a commit on top of the default branch, which no branch holds yet. */
export async function commitOf(places, message, { github, head, files, git }) {
	const tree = await github('/git/trees', { base_tree: head.tree, tree: entriesOf(places, files, git) });
	return github('/git/commits', { message, tree: tree.sha, parents: [head.sha] });
}

const blobOf = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');

/** Whether a pull request holds what the action would write today, file by file, and nothing else. */
export async function holdsToday(pull, places, { github, files, git }) {
	const wanted = new Map(entriesOf(places, files, git).map(({ path, content }) => [path, blobOf(content)]));
	if (pull.changed_files !== wanted.size) return false;
	for (let page = 1; (page - 1) * 100 < wanted.size; page += 1) {
		const held = await github(`/pulls/${pull.number}/files?per_page=100&page=${page}`);
		if (held.some((file) => wanted.get(file.filename) !== file.sha)) return false;
	}
	return true;
}

export const commitMark = (sha) => `<!-- commit ${sha} -->`;
export const headQuery = (owner, branch) => `head=${encodeURIComponent(`${owner}:${branch}`)}`;

/** Opens a pull request on a new branch; null when it is a draft and the repository takes none. */
export async function open(branch, commit, { title, body }, isDraft, { github, base }) {
	await github('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
	try {
		const opened = await github('/pulls', { title, body, head: branch, base, draft: isDraft });
		// A label is a way to find it: without the right to set one, the pull request stands.
		await github(`/issues/${opened.number}/labels`, { labels: [LABEL] }).catch(() => {});
		return opened;
	} catch (error) {
		await github(`/git/refs/heads/${branch}`, null, 'DELETE');
		if (isDraft && error.status === 422) return null;
		throw error;
	}
}

export const noDraft = ({ new: value, from }) => `${value} is announced for ${from}; no draft pull request in this repository, it will be proposed that day`;
