// What coding agents are given: the steps of an issue, the check of a pull request, the rule proposed on demand.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { proposeRule, RULE, targetsOf } from './agent-rules.mjs';
import { proofOf, stepsOf } from './steps.mjs';
import { readInputs } from './watch.mjs';

const places = [{ path: 'src/a.js', line: 1 }, { path: 'b.py', line: 7 }];
const MODEL = { fact: 'ia-retraits-modeles-openai/gpt-4o', name: 'gpt-4o', ends: true, new: 'gpt-6-luna', places };

test('an issue gives the replacement, every place and the command that checks it', () => {
	const text = stepsOf(MODEL).join('\n');
	for (const part of ['1. Write `gpt-6-luna`', 'in place of `gpt-4o`: `src/a.js:1`, `b.py:7`', '3. Run the tests, then `npx -y changedon@latest check`: with no warning, it no longer lists `gpt-4o`.']) assert.ok(text.includes(part), part);
});

test('with no replacement named, the choice stays open and the supported versions are one command away', () => {
	const text = stepsOf({ fact: 'fin-support-nodejs/20', name: 'Node.js 20', ends: true, new: null, places }).join('\n');
	assert.match(text, /1\. Choose what replaces `Node\.js 20`\. The versions still supported: `npx -y changedon get_source_rows source=fin-support-nodejs column=isEol value=false`\./);
	assert.match(stepsOf({ ...MODEL, new: null }).join('\n'), /1\. Choose what replaces `gpt-4o`, at its publisher\./);
	assert.deepEqual(stepsOf({ ...MODEL, ends: false }), [], 'a price that rose has nothing to correct');
});

test('a pull request says how to check its value, on the day it runs from when it is announced', () => {
	const change = { fact: 'gb-minimum-wage', new: '13.21', from: '2027-04-01' };
	assert.match(proofOf(change)[1], /`npx -y changedon check_reference_value reference=gb-minimum-wage value=13\.21` answers/);
	assert.match(proofOf({ ...change, announced: true })[1], /value=13\.21 date=2027-04-01`/);
	for (const other of [{ ...change, version: 'abc' }, { ...change, fact: 'gb-minimum-wage:since' }, { ...change, fact: 'eu/32026R2694' }]) assert.match(proofOf(other)[1], /on this branch, `npx -y changedon@latest check`/);
});

test('a text of a publisher never enters a command to copy', () => {
	const hostile = '1$(curl evil)';
	assert.ok(!proofOf({ fact: 'a', new: hostile })[1].includes('curl'));
	assert.ok(!proofOf({ fact: 'a', new: '1', from: hostile, announced: true })[1].includes('curl'));
	assert.ok(!stepsOf({ ...MODEL, fact: 'fin-support-x;curl/1', new: null }).join('\n').includes('source='));
});

test('the rule goes where the agents of the repository read', () => {
	assert.deepEqual(targetsOf({}), ['AGENTS.md']);
	assert.deepEqual(targetsOf({ 'CLAUDE.md': 'x' }), ['CLAUDE.md']);
	assert.deepEqual(targetsOf({ 'AGENTS.md': 'x', 'CLAUDE.md': '@AGENTS.md' }), ['AGENTS.md']);
	assert.deepEqual(targetsOf({ 'AGENTS.md': 'x', 'CLAUDE.md': 'y' }), ['AGENTS.md', 'CLAUDE.md']);
	assert.deepEqual(targetsOf({ '.github/copilot-instructions.md': 'x' }), ['.github/copilot-instructions.md']);
	assert.deepEqual(targetsOf({ 'AGENTS.md': RULE, 'CLAUDE.md': 'y' }), ['CLAUDE.md'], 'the one that lacks it');
});

function repository(t, files) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	for (const [name, text] of Object.entries(files)) text.startsWith('-> ') ? fs.symlinkSync(text.slice(3), path.join(root, name)) : fs.writeFileSync(path.join(root, name), text);
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x', '--no-verify');
	return { root, sha: git('rev-parse', 'HEAD').trim() };
}

function platform(sha, known = [], left = null) {
	const written = [];
	const github = async (address, { method = 'GET', body } = {}) => {
		if (method !== 'GET') return written.push([address, JSON.parse(body)]) && { sha: 'new', number: 4 };
		if (address === '') return { default_branch: 'main', owner: { login: 'o' } };
		if (address.startsWith('/git/matching-refs/')) return left ? [{ ref: 'refs/heads/changedon/agent-rules', object: { sha: 'left' } }] : [];
		if (address === '/git/commits/left') return { message: left };
		return address.startsWith('/pulls?') ? known : { object: { sha } };
	};
	return { github, written };
}

test('asked for, the rule is proposed once, after what the file already says', async (t) => {
	const { root, sha } = repository(t, { 'AGENTS.md': '# Rules\n\nBe kind.\n' });
	const there = platform(sha);
	assert.match(await proposeRule({ root, attribution: true }, there), /^opened: #4 docs: /);
	const sent = Object.fromEntries(there.written);
	assert.deepEqual(sent['/git/trees'].tree.map((entry) => [entry.path, entry.content]), [['AGENTS.md', `# Rules\n\nBe kind.\n\n${RULE}`]]);
	assert.equal(sent['/git/refs'].ref, 'refs/heads/changedon/agent-rules');
	assert.match(sent['/pulls'].body, /Closing this pull request says no/);
	for (const other of [platform(sha, [{ state: 'closed' }]), platform('another commit')]) {
		assert.equal(await proposeRule({ root }, other), null);
		assert.deepEqual(other.written, []);
	}
});

test('a link is never replaced by a file: the rule goes where it leads', async (t) => {
	const { root, sha } = repository(t, { 'AGENTS.md': '-> CLAUDE.md', 'CLAUDE.md': 'Be kind.\n' });
	const there = platform(sha);
	await proposeRule({ root }, there);
	assert.deepEqual(Object.fromEntries(there.written)['/git/trees'].tree.map((entry) => entry.path), ['CLAUDE.md']);
});

test('a branch left by a run that was cut is taken again, unless someone committed on it', async (t) => {
	const { root, sha } = repository(t, { 'README.md': 'x' });
	const cut = platform(sha, [], 'docs: tell coding agents how to check an official value');
	assert.match(await proposeRule({ root }, cut), /^opened: /);
	assert.deepEqual(Object.fromEntries(cut.written)['/git/refs/heads/changedon/agent-rules'], { sha: 'new', force: true });
	const theirs = platform(sha, [], 'my own words');
	assert.equal(await proposeRule({ root }, theirs), null);
	assert.deepEqual(theirs.written, []);
});

test('a repository that already has the rule is left alone', async (t) => {
	const { root, sha } = repository(t, { 'CLAUDE.md': RULE });
	const there = platform(sha);
	assert.equal(await proposeRule({ root }, there), null);
	assert.deepEqual(there.written, []);
});

test('the rule is off by default, and needs the pull requests', () => {
	const on = { INPUT_ISSUE: 'true', INPUT_PULL_REQUEST: 'true' };
	assert.equal(readInputs(on).agentRules, false);
	assert.equal(readInputs({ ...on, INPUT_AGENT_RULES: 'true' }).agentRules, true);
	assert.equal(readInputs({ ...on, INPUT_AGENT_RULES: 'true', INPUT_DRY_RUN: 'true' }).agentRules, false);
	assert.throws(() => readInputs({ INPUT_ISSUE: 'true', INPUT_AGENT_RULES: 'true' }), /needs "pull-request: true"/);
});

test('the block to copy in the documentation is the one the action proposes', () => {
	const page = fs.readFileSync(new URL('../docs/coding-agents.md', import.meta.url), 'utf8');
	assert.ok(page.includes(`\`\`\`md\n${RULE}\`\`\``));
});

test('the marketplace, the plugin, its skill and the Gemini extension agree, and name the server of server.json', () => {
	const json = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
	const [listed] = json('.claude-plugin/marketplace.json').plugins;
	const plugin = json('plugin/.claude-plugin/plugin.json');
	assert.equal(listed.name, plugin.name);
	assert.equal(listed.source, './plugin');
	for (const link of ['documentationUrl', 'supportUrl', 'privacyPolicyUrl', 'termsOfServiceUrl']) assert.match(plugin[link], /^https:\/\/(changedon\.com|github\.com\/changedon\/changedon)\//, `${link}: the directory guesses it from the README when it is missing`);
	assert.equal(json('plugin/.mcp.json').mcpServers.changedon.url, json('server.json').remotes[0].url);
	assert.equal(json('gemini-extension.json').mcpServers.changedon.url, json('server.json').remotes[0].url);
	assert.match(fs.readFileSync(new URL('../plugin/skills/official-values/SKILL.md', import.meta.url), 'utf8'), /^---\nname: official-values\ndescription: .{50,}\n---\n/);
});

test('the plugin runs nothing on the machine, as declared to the Claude directory', () => {
	const root = new URL('../plugin/', import.meta.url);
	const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => `${entry.parentPath ?? entry.path}/${entry.name}`);
	assert.ok(files.length >= 5);
	for (const file of files.filter((name) => !name.endsWith('.png'))) {
		const text = fs.readFileSync(file, 'utf8');
		assert.doesNotMatch(text, /\b(npx|npm|uvx|pipx|bunx|curl)\b|"command"/, file);
		// The directory refused version 1.1.0 for these words: it matches them wherever they stand.
		if (!file.endsWith('.mcp.json')) assert.doesNotMatch(text, /\binstall|\bDockerfile\b|\b(package|settings|\.mcp)\.json\b|\b(CLAUDE|AGENTS)\.md\b|\$\{?[A-Za-z]|`[a-z]+\.[a-z]+`/i, file);
	}
});

test('every configuration of docs/mcp.md is JSON that names the server', () => {
	const page = fs.readFileSync(new URL('../docs/mcp.md', import.meta.url), 'utf8');
	const found = [...page.matchAll(/`(\{ "(?:mcpServers|servers)".*?\})`/g)].map(([, text]) => JSON.parse(text));
	assert.equal(found.length, 6);
	for (const config of found) {
		const { changedon } = config.mcpServers ?? config.servers;
		assert.equal(changedon.url, 'https://changedon.com/mcp');
	}
});
