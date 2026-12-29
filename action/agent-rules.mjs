// Proposes, once and only when the workflow asks for it, the rule that tells coding agents how to check an official value.
import { execFileSync } from 'node:child_process';
import { signed } from './attribution.mjs';
import { safeGit } from '../client/src/check/files.mjs';
import { LABEL, PREFIX } from '../client/src/check/telling.mjs';

/** The block of docs/coding-agents.md; a test keeps the two the same. */
export const RULE = `## Official values

When you add or change an official number (a minimum wage, a tax rate or threshold, a central bank rate), an AI model or a runtime version, check it with [changedon](https://github.com/changedon/changedon):

- Read a number: \`npx -y changedon check_reference_value reference="<words>"\` gives the value in force, the day it runs from, the next one when it is dated, and the page to cite.
- Mark it in a comment on its line, with the \`reference\` of that answer: \`// changedon: ecb-deposit-facility-rate\`.
- When no reference fits, take the number from its publisher and write the address in the comment.
- An AI model or a runtime version needs no reference and no comment.
- Then run \`npx -y changedon check\`: it lists the marked numbers, AI models and runtime versions of the repository that changed or will end. It sends the names it looks up, never your files.
`;
const BRANCH = `${PREFIX}agent-rules`;
const TITLE = 'docs: tell coding agents how to check an official value';
const AGENTS = 'AGENTS.md';
const CLAUDE = 'CLAUDE.md';
const COPILOT = '.github/copilot-instructions.md';

const gitIn = (root) => (...args) => execFileSync('git', [...safeGit(root), ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** The committed text of a file, null when it is not tracked or is a link. */
function textOf(git, file) {
	const entry = git('ls-files', '-s', '--', file);
	return entry.startsWith('100') ? git('cat-file', 'blob', `HEAD:${file}`) : null;
}

/** The files that take the rule: those the agents of this repository read, AGENTS.md when there is none. */
export function targetsOf(texts) {
	const [agents, claude, copilot] = [AGENTS, CLAUDE, COPILOT].map((file) => texts[file] ?? null);
	if (agents === null && claude === null) return [copilot === null ? AGENTS : COPILOT];
	return [...(agents === null ? [] : [AGENTS]), ...(claude === null || (agents !== null && claude.includes(AGENTS)) ? [] : [CLAUDE])];
}

const withRule = (text) => (text?.trim() ? `${text.trimEnd()}\n\n${RULE}` : RULE);

const bodyOf = (files) => [
	`Asked for by \`agent-rules: true\` in the workflow of this repository. It adds one section to ${files.map((file) => `\`${file}\``).join(' and ')}, read by coding agents, and changes nothing else.`,
	'',
	'Edit it as you like before you merge. Closing this pull request says no: it is not proposed again.'
].join('\n');

/** Opens the pull request of the rule; null when it was already proposed, or when a file has it. */
export async function proposeRule({ root, attribution }, { github }) {
	const git = gitIn(root);
	const texts = Object.fromEntries([AGENTS, CLAUDE, COPILOT].map((file) => [file, textOf(git, file)]));
	if (Object.values(texts).some((text) => text?.includes('npx -y changedon'))) return null;
	const { default_branch: base, owner } = await github('');
	const post = (path, body) => github(path, { method: 'POST', body: JSON.stringify(body) });
	const known = await github(`/pulls?state=all&head=${encodeURIComponent(`${owner.login}:${BRANCH}`)}`);
	const sha = git('rev-parse', 'HEAD').trim();
	if (known.length || (await github(`/git/ref/heads/${base}`)).object.sha !== sha) return null;
	const files = targetsOf(texts);
	const tree = await post('/git/trees', { base_tree: git('rev-parse', 'HEAD^{tree}').trim(), tree: files.map((path) => ({ path, mode: '100644', type: 'blob', content: withRule(texts[path]) })) });
	const commit = await post('/git/commits', { message: TITLE, tree: tree.sha, parents: [sha] });
	await post('/git/refs', { ref: `refs/heads/${BRANCH}`, sha: commit.sha });
	const pull = await post('/pulls', { ...signed({ title: TITLE, body: bodyOf(files) }, { attribution }), head: BRANCH, base }).catch(async (error) => {
		await github(`/git/refs/heads/${BRANCH}`, { method: 'DELETE' }).catch(() => {});
		throw error;
	});
	await post(`/issues/${pull.number}/labels`, { labels: [LABEL] }).catch(() => {});
	return `opened: #${pull.number} ${TITLE}`;
}
