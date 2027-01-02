// Trial repositories written by hand, and answers of changedon.com and GitHub written by hand: nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { dayOf } from '../client/src/check/calendar.mjs';
import { cycleOf, isRead, modelsIn, onlyMajor, runtimesIn } from '../client/src/check/references.mjs';
import { ignored } from '../client/src/check/files.mjs';
import { issueOf } from './issues.mjs';
import { watch } from './watch.mjs';

const NOW = new Date('2026-12-28T10:00:00Z');
const MODEL_COLUMNS = ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement'];
const LISTS = {
	'ia-retraits-modeles-openai': [MODEL_COLUMNS, [
		['gpt-6-luna', 'false', '', 'gpt-6-luna', 'N/A'],
		['gpt-4o', 'false', '2027-01-14', 'gpt-4o-2024-11-20, gpt-4o-2024-05-13', 'gpt-6-luna'],
		['gpt-4.1', 'false', '2027-01-14', 'gpt-4.1-2025-04-14', 'gpt-6-luna'],
		['gpt-4o-mini-transcribe', 'false', '2027-01-20', 'gpt-4o-mini-transcribe-2025-03-20, gpt-4o-mini-transcribe-2025-12-15', 'gpt-4o-mini-transcribe-2025-12-15'],
		['gpt-4-turbo', 'true', '2026-10-23', 'gpt-4-turbo-2024-04-09', 'gpt-5.6-sol'],
		['sora-2', 'true', '2026-09-24', 'sora-2-2025-12-08, sora-2', '—'],
		['o3', 'true', '2026-12-11', 'o3-2025-04-16', 'gpt-6.2-sol']
	]],
	'ia-retraits-modeles-claude': [['name', 'isEol', 'eolFrom', 'custom.recommendedReplacement'], [
		['claude-opus-5-6', 'false', '2027-12-21', 'N/A'],
		['claude-haiku-4-5-20251001', 'true', '2026-10-15', 'N/A'],
		['claude-sonnet-4-5-20250929', 'true', '2026-11-30', 'claude-sonnet-5-6'],
		['claude-3-5-sonnet-20241022', 'true', '2025-10-28', 'claude-sonnet-5-5'],
		['claude-3-5-sonnet-20240620', 'true', '2025-10-28', 'claude-sonnet-5-5']
	]],
	'ia-openai-specification-api': [['Model ID', 'Retirement date'], [['gpt-4o', '2027-01-14']]],
	'ia-anthropic-sdk-modeles': [['Model ID', 'Retirement date'], [['claude-opus-4-5-20251101', '2027-01-22']]],
	'ia-google-cloud-retraits': [['Model ID', 'Retirement date', 'Replacement model ID'], [
		['gemini-3.8-flash', 'September 2, 2027 or later', ''],
		['gemini-2.5-flash-lite', 'October 20, 2026', 'gemini-3.8-flash']
	]],
	'fin-support-nodejs': [['name', 'eolFrom'], [['26', '2029-04-30'], ['24', '2028-04-30'], ['22', '2027-04-30'], ['20', '2026-04-30']]],
	'fin-support-python': [['cycle', 'eol'], [['3.14', '2030-10-31'], ['3.9', '2025-10-31']]],
	'fin-support-go': [['name', 'eolFrom'], [['1.27', ''], ['1.25', '2026-08-19']]],
	'fin-support-aws-lambda': [['cycle', 'eol', 'support'], [['nodejs20.x', '2027-08-31', '2026-04-30'], ['nodejs24.x', '2028-07-01', '2028-04-30']]]
};
const SCHEDULED = [
	{ source: 'ia-retraits-modeles-openai', id: 'gpt-4o', date: '2027-01-14' },
	{ source: 'ia-retraits-modeles-openai', id: 'gpt-4.1', date: '2027-01-14' },
	{ source: 'ia-retraits-modeles-openai', id: 'gpt-4o-mini-transcribe-2025-03-20', date: '2027-01-20' }
];

/** changedon.com and GitHub answered from memory; `issues` is the state of the tracker, `asked` every address called. */
function world({ scheduled = SCHEDULED, issues = [], precisions = {}, unread = [], main = null, refuse = () => false } = {}) {
	const asked = [];
	const there = { root: null };
	const json = (value) => ({ ok: true, status: 200, json: async () => value });
	const changedon = (url) => {
		if (url.pathname.endsWith('/list_scheduled_changes')) return json({ result: { scheduled, sources_not_read: unread.map((source) => ({ source, reason: 'not_read_row_by_row' })), next_offset: null } });
		if (url.pathname.endsWith('/search_changes')) return json({ result: { rows: [], next_offset: null } });
		const [columns, rows] = LISTS[url.searchParams.get('source')];
		const offset = Number(url.searchParams.get('offset'));
		const page = rows.slice(offset, offset + 4);
		const vague = precisions[url.searchParams.get('source')] ?? [];
		const date_precisions = vague.filter((p) => p.row >= offset && p.row < offset + 4).map((p) => ({ ...p, row: p.row - offset }));
		return json({ result: { readable: true, columns, rows: page, ...(date_precisions.length && { date_precisions }), proof: { page: 'https://changedon.com/proof/abc/' }, next_offset: offset + 4 < rows.length ? offset + 4 : null } });
	};
	const github = (url, { method = 'GET', body } = {}) => {
		if (refuse(method, url.pathname)) return { ok: false, status: 502, json: async () => ({}) };
		if (url.pathname === '/repos/o/r') return json({ default_branch: 'main' });
		if (url.pathname.endsWith('/git/ref/heads/main')) return json({ object: { sha: main ?? there.root } });
		if (method === 'GET') return json(issues.slice((url.searchParams.get('page') - 1) * 100, url.searchParams.get('page') * 100));
		const sent = JSON.parse(body);
		const number = Number(url.pathname.split('/')[5]);
		if (url.pathname.endsWith('/comments')) issues.find((i) => i.number === number).comments.push(sent.body);
		else if (method === 'PATCH') Object.assign(issues.find((i) => i.number === number), sent);
		else issues.push({ number: issues.length + 1, state: 'open', comments: [], ...sent });
		return json({});
	};
	const fetch = async (address, options) => {
		const url = new URL(address);
		asked.push(url);
		return url.hostname === 'changedon.com' ? changedon(url) : github(url, options);
	};
	return Object.assign(there, { fetch, issues, asked });
}

function repository(t, files) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	for (const [name, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		fs.writeFileSync(path.join(root, name), text);
	}
	execFileSync('git', ['init', '-q'], { cwd: root });
	execFileSync('git', ['add', '-A'], { cwd: root });
	execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x', '--no-verify', '--allow-empty'], { cwd: root });
	return root;
}

const headOf = (root) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
/** One run on a repository whose last commit is the one of the default branch, unless `main` says another. */
const run = (root, there, vars = {}) => (there.root = headOf(root)) && watch({ INPUT_ISSUE: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'abc', GITHUB_WORKSPACE: root, ...vars }, { fetch: there.fetch, now: NOW, wait: async () => {} });
const names = (result) => result.changes.map((c) => c.name);

test('a retired model opens one issue, with the line, the day, the replacement and the proof', async (t) => {
	const there = world();
	const root = repository(t, { 'src/chat.py': 'import openai\nreply = client.responses.create(model="gpt-4-turbo", input=q)\n' });
	const result = await run(root, there);
	assert.deepEqual(names(result), ['gpt-4-turbo']);
	assert.equal(there.issues.length, 1);
	const { title, body, labels } = there.issues[0];
	assert.equal(title, 'gpt-4-turbo ended on 2026-10-23');
	assert.deepEqual(labels, ['changedon']);
	assert.match(body, /\[`src\/chat\.py:2`\]\(https:\/\/github\.com\/o\/r\/blob\/abc\/src\/chat\.py#L2\)/);
	assert.match(body, /\(OpenAI, read on endoflife\.date\) ended on 2026-10-23 \(66 days ago\)/);
	assert.match(body, /\| `gpt-4-turbo` \| `gpt-5\.6-sol` \|/);
	assert.match(body, /The new one is named by the publisher/);
	assert.match(body, /https:\/\/changedon\.com\/proof\/abc\//);
});

test('an unread list stops the reading only when the action uses it', async (t) => {
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n" });
	assert.deepEqual(names(await run(root, world({ unread: ['ia-google-gemini-retraits'] }))), ['gpt-4o']);
	const blind = await run(root, world({ unread: ['ia-retraits-modeles-openai'] }));
	assert.deepEqual(names(blind), []);
	assert.match(blind.unread.join(), /ia-retraits-modeles-openai: its dates cannot be read today/);
});

test('a list of versions that is closed is told, and does not hide the others', async (t) => {
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n", '.github/workflows/ci.yml': 'jobs:\n  a:\n    runs-on: ubuntu-22.04\n' });
	const there = world();
	const { fetch } = there;
	there.fetch = async (url, options) => (String(url).includes('github-runners') ? new Response(JSON.stringify({ error: 'not an open source' }), { status: 404 }) : fetch(url, options));
	const result = await run(root, there);
	assert.deepEqual(names(result), ['gpt-4o']);
	assert.match(result.unread.join(), /^versions not read: fin-support-github-runners-editeur: not an open source$/);
	assert.match(result.summary, /Not read: versions not read/);
});

test('a second run opens nothing, and a closed issue stays closed', async (t) => {
	const there = world();
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n" });
	await run(root, there);
	assert.deepEqual((await run(root, there)).opened, []);
	there.issues[0].state = 'closed';
	there.issues[0].title = 'gpt-4o is retired on 2027-01-01';
	assert.deepEqual((await run(root, there)).opened, []);
	assert.equal(there.issues.length, 1);
});

test('an issue past the first page of the tracker is still found', async (t) => {
	const issues = Array.from({ length: 100 }, (_, i) => ({ number: i + 1, state: 'closed', title: 'x', body: null, comments: [] }));
	issues.push({ number: 101, state: 'open', title: 'gpt-4o is retired on 2027-01-14', body: '<!-- changedon:ia-retraits-modeles-openai/gpt-4o -->', comments: [] });
	const there = world({ issues });
	await run(repository(t, { 'a.js': "const model = 'gpt-4o';\n" }), there);
	assert.equal(issues.length, 101);
});

test('when the publisher moves the day, the open issue is corrected and says so', async (t) => {
	const there = world();
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n" });
	await run(root, there);
	const moved = world({ issues: there.issues, scheduled: [{ ...SCHEDULED[0], date: '2027-02-14' }] });
	await run(root, moved);
	assert.equal(there.issues.length, 1);
	assert.equal(there.issues[0].title, 'gpt-4o ends on 2027-02-14');
	assert.deepEqual(there.issues[0].comments, ['The day moved from 2027-01-14 to 2027-02-14.']);
});

test('a day moved far away still corrects the open issue, and what was written there stays', async (t) => {
	const there = world();
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n" });
	await run(root, there);
	const [issue] = there.issues;
	issue.title += ' (Bob)';
	issue.body += '\nMy note.';
	assert.deepEqual((await run(root, there)).opened, []);
	await run(root, world({ issues: there.issues, scheduled: [{ ...SCHEDULED[0], date: '2028-01-14' }] }));
	assert.equal(there.issues.length, 1);
	assert.equal(issue.title, 'gpt-4o ends on 2028-01-14 (Bob)');
	assert.match(issue.body, /ends on 2028-01-14 \([\s\S]*<!-- ends on 2028-01-14 -->[\s\S]*My note\./);
	assert.deepEqual(issue.comments, ['The day moved from 2027-01-14 to 2028-01-14.']);
});

test('a day given by the publisher itself is told like the one repeated by a list, and keeps the issue already open', async (t) => {
	const scheduled = [
		{ source: 'ia-openai-specification-api', id: 'gpt-4o', date: '2027-01-14' },
		{ source: 'ia-openai-specification-api', id: 'gpt-4o-2024-11-20', date: '2027-02-14' },
		{ source: 'ia-anthropic-sdk-modeles', id: 'claude-opus-4-5-20251101', date: '2027-01-22', replacement: 'claude-opus-5-6' }
	];
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n", 'b.js': "const model = 'claude-opus-4-5-20251101';\n", 'c.js': "const model = 'gpt-4o-2024-11-20';\n" });
	const there = world();
	await run(root, there);
	assert.equal(there.issues.length, 1, 'read in the list that repeats: gpt-4o alone');
	const result = await run(root, world({ scheduled, issues: there.issues }));
	assert.deepEqual(names(result).sort(), ['claude-opus-4-5-20251101', 'gpt-4o', 'gpt-4o-2024-11-20']);
	assert.deepEqual(there.issues.map((i) => i.title).sort(), ['claude-opus-4-5-20251101 ends on 2027-01-22', 'gpt-4o ends on 2027-01-14', 'gpt-4o-2024-11-20 ends on 2027-02-14']);
	assert.ok(there.issues.every((i) => i.state === 'open'));
	const claude = result.changes.find((c) => c.name === 'claude-opus-4-5-20251101');
	assert.deepEqual([claude.publisher, claude.new, claude.page], ['Anthropic', 'claude-opus-5-6', 'https://changedon.com/ia-anthropic-sdk-modeles/']);
});

test('the lists under the names changedon.com gives since 2026-12-29 tell the same, and find the issue already open', async (t) => {
	const PUBLIC = { 'ia-retraits-modeles-openai': 'ai-model-retirements-openai', 'ia-openai-specification-api': 'ai-openai-api-specification', 'ia-anthropic-sdk-modeles': 'ai-anthropic-sdk-models' };
	const scheduled = [...SCHEDULED, { source: 'ia-openai-specification-api', id: 'gpt-4o-2024-11-20', date: '2027-02-14' }, { source: 'ia-anthropic-sdk-modeles', id: 'claude-opus-4-5-20251101', date: '2027-01-22' }];
	const root = repository(t, { 'a.js': "const model = 'gpt-4o';\n", 'b.js': "const model = 'claude-opus-4-5-20251101';\n", 'c.js': "const model = 'gpt-4o-2024-11-20';\n" });
	const there = world({ scheduled });
	const before = await run(root, there);
	assert.equal(before.changes.length, 3);
	const after = await run(root, world({ scheduled: scheduled.map((row) => ({ ...row, source: PUBLIC[row.source] ?? row.source })), issues: there.issues }));
	assert.deepEqual(after.changes, before.changes);
	assert.deepEqual(after.opened, []);
});

test('two names of one model given with the same day are one issue', async (t) => {
	const scheduled = ['gpt-4.1', 'gpt-4.1-2025-04-14'].map((id) => ({ source: 'ia-openai-specification-api', id, date: '2027-01-14' }));
	const root = repository(t, { 'a.js': "const model = 'gpt-4.1';\n", 'b.js': "const model = 'gpt-4.1-2025-04-14';\n" });
	for (const order of [scheduled, scheduled.toReversed()]) assert.deepEqual(names(await run(root, world({ scheduled: order }))), ['gpt-4.1']);
});

test('a file name writes no mention, no comment and no broken link', () => {
	const finding = { fact: 's/x', name: 'x', publisher: 'p', ends: true, old: 'x', new: null, from: '2027-01-14', days: 1, page: 'p', proof: null, gesture: 'issue', places: [{ path: 'a](x) @octocat <!-- changedon:s/other -->.py', line: 1 }, { path: 'src/C#/a.cs', line: 2 }] };
	const { body } = issueOf(finding, '2026-12-28', { server: 'https://g', repository: 'o/r', sha: 'abc' });
	assert.doesNotMatch(body, /<!-- changedon:s\/other/);
	assert.match(body, /\[`src\/C#\/a\.cs:2`\]\(https:\/\/g\/o\/r\/blob\/abc\/src\/C%23\/a\.cs#L2\)/);
	assert.match(body, /\[`a\]\(x\) @octocat/);
});

test('with a source, an issue past the first hundred is not opened again', async () => {
	const change = { name: 'PSAN', publisher: 'AMF', date: '2026-12-27', page: 'p', proof: null };
	const page = (n) => (n === '1' ? Array.from({ length: 100 }, () => ({ title: 'x' })) : [{ title: 'amf-psan changed on 2026-12-27' }]);
	const fetch = async (url) => ({ ok: true, status: 200, json: async () => (new URL(url).hostname === 'changedon.com' ? { result: { registers: [change] } } : page(new URL(url).searchParams.get('page'))) });
	const result = await watch({ INPUT_SOURCE: 'amf-psan', INPUT_ISSUE: 'true', GITHUB_REPOSITORY: 'o/r' }, { fetch, now: NOW });
	assert.deepEqual(result.opened, []);
});

test('a healthy model and a maintained runtime open nothing and give a green summary', async (t) => {
	const there = world();
	const root = repository(t, { 'a.ts': "const a = 'claude-opus-5-6';\nconst b = 'gpt-6-luna';\n", '.nvmrc': 'v24.1.0\n', Dockerfile: 'FROM python:3.14-slim\n' });
	const result = await run(root, there, { INPUT_FAIL_ON_CHANGE: 'true' });
	assert.equal(result.changed, false);
	assert.equal(result.failed, false);
	assert.deepEqual(there.issues, []);
	assert.match(result.summary, /^Nothing to tell: 3 files read/);
});

test('an unsupported Node.js is one issue for all the places that declare it', async (t) => {
	const there = world();
	const root = repository(t, {
		'.nvmrc': '20\n',
		'package.json': '{\n  "engines": {\n    "node": "20.x"\n  }\n}\n',
		'.github/workflows/ci.yml': "jobs:\n  a:\n    steps:\n      - uses: actions/setup-node@v4\n        with:\n          node-version: '20'\n",
		Dockerfile: 'FROM --platform=linux/amd64 node:20.11-alpine AS build\n'
	});
	const result = await run(root, there);
	assert.deepEqual(names(result), ['Node.js 20']);
	assert.deepEqual(result.changes[0].places.map((p) => `${p.path}:${p.line}`).sort(), ['.github/workflows/ci.yml:6', '.nvmrc:1', 'Dockerfile:1', 'package.json:3']);
	assert.equal(there.issues[0].title, 'Node.js 20 ended on 2026-04-30');
});

test('an AWS Lambda runtime is told by the day AWS deprecates it', async (t) => {
	const result = await run(repository(t, { 'template.yaml': 'Runtime: nodejs20.x\n', 'main.tf': 'runtime = "nodejs24.x"\n' }), world());
	assert.deepEqual(result.changes.map((c) => [c.name, c.from]), [['AWS Lambda runtime nodejs20.x', '2026-04-30']]);
});

test('false friends stay silent', async (t) => {
	const there = world();
	const result = await run(repository(t, {
		'variant.py': 'model = "gpt-4o-mini-transcribe"\nother = "gpt-4o-2024-05-13"\n',
		'announced_no_day.py': 'model = "claude-haiku-4-5-20251001"\nalias = "claude-haiku-4-5"\ntwo = "claude-3-5-sonnet"\n',
		'gemini_api.py': 'import google.generativeai as genai\nmodel = "gemini-2.5-flash-lite"\n',
		'azure.py': 'client = AzureOpenAI()\nmodel = "gpt-4o"\n',
		'bedrock.py': 'model = "bedrock/claude-sonnet-4-5-20250929"\n',
		'prices.ts': "const prices = {\n  'gpt-4o': 5,\n};\nif (model === 'gpt-4o') cap();\ntype M = 'gpt-4o' | 'gpt-4.1';\n",
		'menu.ts': "const menu = ['gpt-4o', 'gpt-4.1'];\nconst item = { id: 'gpt-4o' };\n",
		'words.c.json': '{ "level": "o3", "text": "try `gpt-4o` or \'gpt-4o\'" }\n',
		'comment.js': "// model: 'gpt-4o'\ncall(); // was 'gpt-4o'\n",
		'docstring.py': '    - A string with the name (e.g., "gpt-4o")\n',
		'documented.py': 'def f():\n    """Example:\n\n    client = Client(model="gpt-4o")\n    """\n    return "gpt-4o" in name\n',
		'split.py': 'splitter = Splitter.from_tiktoken_encoder(\n    chunk_size=9,\n    model_name="gpt-4o",\n)\n',
		'README.md': 'model = "gpt-4o"\n',
		'tests/a.py': 'model = "gpt-4o"\n',
		'package.json': '{ "engines": { "node": ">=20" } }\n',
		'.github/workflows/ci.yml': 'node-version: ${{ matrix.node }}\nnode: [20, 24]\n',
		Dockerfile: 'FROM someone/node:20\nFROM node:lts\nFROM build20\n'
	}), there);
	assert.deepEqual(result.changes, []);
	assert.deepEqual(there.issues, []);
	assert.match(result.summary, /Left as they are/);
	assert.match(result.summary, /azure\.py:2: the file also names another platform/);
	assert.match(result.summary, /gemini_api\.py:2: the date holds for Google Cloud/);
});

test('the version a date holds for is told, under its own name', async (t) => {
	const result = await run(repository(t, { 'a.py': 'model = "gpt-4o-mini-transcribe-2025-03-20"\n' }), world());
	assert.deepEqual(result.changes.map((c) => [c.name, c.new]), [['gpt-4o-mini-transcribe-2025-03-20', 'gpt-4o-mini-transcribe-2025-12-15']]);
});

test('the model of a configuration file, a prefix, a default and a Vertex call are read', async (t) => {
	const result = await run(repository(t, {
		'config.yaml': 'model: gpt-4o # main\n',
		'.env.example': 'MODEL=anthropic/claude-sonnet-4-5\n',
		'run.sh': 'M=${MODEL:-gpt-4-turbo}\n',
		'reason.js': "const model = process.env.MODEL || 'o3';\n",
		'vertex.py': 'vertexai.init()\nm = GenerativeModel("gemini-2.5-flash-lite")\n'
	}), world());
	assert.deepEqual(names(result).sort(), ['claude-sonnet-4-5-20250929', 'gemini-2.5-flash-lite', 'gpt-4-turbo', 'gpt-4o', 'o3']);
});

test('only names of public lists leave, never what the repository holds', async (t) => {
	const there = world();
	await run(repository(t, { 'secret-name.py': 'model = "gpt-4o"\n', '.nvmrc': '20' }), there, { INPUT_ISSUE: 'false' });
	assert.ok(there.asked.every((url) => url.hostname === 'changedon.com'));
	assert.doesNotMatch(there.asked.join('\n'), /gpt-4o|secret-name|=20(&|$)/);
});

test('within and ignore narrow what is told', async (t) => {
	const files = { 'app/a.py': 'model = "gpt-4o"\n', 'old/b.py': 'model = "gpt-4-turbo"\n' };
	assert.deepEqual(names(await run(repository(t, files), world(), { INPUT_WITHIN: '10' })), ['gpt-4-turbo']);
	assert.deepEqual(names(await run(repository(t, files), world(), { INPUT_IGNORE: 'old/, **/*.md' })), ['gpt-4o']);
	await assert.rejects(run(repository(t, files), world(), { INPUT_WITHIN: 'soon' }), /within must be a whole number/);
});

test('a list of versions that changedon.com does not give is named, and is no false green', async (t) => {
	const root = repository(t, { 'package.json': '{ "engines": { "node": "20" } }\n', 'a.py': 'model = "gpt-4o"\n' });
	const there = world();
	const refused = async (address, options) => (String(address).includes('fin-support-nodejs') ? { ok: false, status: 404, json: async () => ({ error: 'unknown source' }) } : there.fetch(address, options));
	const result = await watch({ GITHUB_WORKSPACE: root, INPUT_FAIL_ON_ERROR: 'true' }, { fetch: refused, now: NOW });
	assert.match(result.unread.join(), /versions not read: fin-support-nodejs: unknown source/);
	assert.match(result.summary, /Not read: versions not read/);
	assert.deepEqual([names(result), result.failed], [['gpt-4o'], true]);
});

test('a list that cannot be read is a warning and no false green, unless asked to fail; no checkout is an error', async (t) => {
	const root = repository(t, { 'a.py': 'model = "gpt-4o"\n' });
	const down = async () => ({ ok: false, status: 503, json: async () => ({}) });
	const result = await watch({ GITHUB_WORKSPACE: root }, { fetch: down, now: NOW });
	assert.equal(result.failed, false);
	assert.match(result.unread.join(), /models and versions not read: .*HTTP 503/);
	assert.match(result.summary, /Not read: /);
	assert.doesNotMatch(result.summary, /Nothing to tell/);
	assert.equal((await watch({ GITHUB_WORKSPACE: root, INPUT_FAIL_ON_ERROR: 'true' }, { fetch: down, now: NOW })).failed, true);
	const register = await watch({ INPUT_SOURCE: 'amf-psan' }, { fetch: down, now: NOW });
	assert.deepEqual([register.failed, register.unread], [false, ['amf-psan: HTTP 503']]);
	const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(empty, { recursive: true }));
	await assert.rejects(watch({ GITHUB_WORKSPACE: empty }, { fetch: down, now: NOW }), /actions\/checkout/);
});

test('with a source, the watch of registers answers as before', async () => {
	const change = { name: 'PSAN', publisher: 'AMF', date: '2026-12-27', added: 1, modified: 0, removed: 2, page: 'https://changedon.com/p', proof: { page: 'https://changedon.com/q' } };
	const sent = [];
	const fetch = async (url, options = {}) => {
		if (options.method === 'POST') sent.push(JSON.parse(options.body));
		return { ok: true, status: 200, json: async () => (new URL(url).hostname === 'changedon.com' ? { result: { registers: [change] } } : []) };
	};
	const result = await watch({ INPUT_SOURCE: 'amf-psan', INPUT_DAYS: '2', INPUT_ISSUE: 'true', GITHUB_REPOSITORY: 'o/r' }, { fetch, now: NOW });
	assert.deepEqual(result.changes, [{ source: 'amf-psan', ...change, proof: 'https://changedon.com/q' }]);
	assert.equal(sent[0].title, 'amf-psan changed on 2026-12-27');
	assert.equal(result.summary, '- [PSAN](https://changedon.com/p), 2026-12-27: 1 added, 0 modified, 2 removed\n');
});

test('versions, ranges, days and paths', () => {
	assert.equal(cycleOf('nodejs', 'v20.11.1'), '20');
	assert.equal(cycleOf('python', '3.9.7'), '3.9');
	assert.equal(cycleOf('python', '3'), null);
	assert.equal(cycleOf('nodejs', 'lts/iron'), null);
	assert.equal(onlyMajor('^20.1.0'), '20');
	assert.equal(onlyMajor('>=20.0.0 <21'), '20');
	assert.equal(onlyMajor('>=20 <23'), null);
	assert.equal(onlyMajor('^18 || ^20'), null);
	assert.equal(dayOf('October 20, 2026'), '2026-10-20');
	assert.equal(dayOf('September 2, 2027 or later'), null);
	assert.equal(ignored('src/**/*.py')('src/a/b.py'), true);
	assert.equal(ignored('src')('srcs/a.py'), false);
	assert.equal(isRead('src/app.test.ts'), false);
	assert.equal(isRead('src/latest.ts'), true);
	assert.deepEqual(runtimesIn('Dockerfile', 'FROM golang:1.25 AS b\n').map((r) => r.cycle), ['1.25']);
	assert.equal(modelsIn('a.py', 'x = "gpt-9"', new Map()).used.length, 0);
});

const NODE_22 = { row: 2, id: '22', column: 'eolFrom', precision: 'quarter', period: '2027-Q2', first_day: '2027-04-01', last_day: '2027-06-30', publisher_text: 'Q2 2027' };

test('an end the publisher gives without a day is told as its period, and counted to the last day of it', async (t) => {
	const there = world({ precisions: { 'fin-support-nodejs': [NODE_22] } });
	const root = repository(t, { '.nvmrc': '22\n' });
	const result = await run(root, there, { INPUT_WITHIN: '200' });
	const [change] = result.changes;
	assert.deepEqual([change.from, change.precision, change.until, change.days], ['2027-Q2', 'quarter', '2027-06-30', 184]);
	const [{ title, body }] = there.issues;
	assert.equal(title, 'Node.js 22 ends in Q2 2027');
	assert.match(body, /ends in Q2 2027 \(no day given by the publisher; the period ends on 2027-06-30, 184 days left\)/);
	assert.ok(!`${title}${body}${result.summary}`.includes('2027-04-30'), 'the day added by the relaying list is never told');
	assert.match(result.summary, /\| Q2 2027 \|/);
	assert.deepEqual((await run(root, there, { INPUT_WITHIN: '200' })).opened, [], 'a second run opens nothing');
	assert.deepEqual((await run(root, world({ precisions: { 'fin-support-nodejs': [NODE_22] } }), { INPUT_WITHIN: '183' })).changes, []);
});

test('an open issue that told an invented day is corrected to the period', async (t) => {
	const root = repository(t, { '.nvmrc': '22\n' });
	const before = world();
	await run(root, before);
	assert.equal(before.issues[0].title, 'Node.js 22 ends on 2027-04-30');
	const now = world({ issues: before.issues, precisions: { 'fin-support-nodejs': [NODE_22] } });
	await run(root, now, { INPUT_WITHIN: '200' });
	assert.equal(now.issues[0].title, 'Node.js 22 ends in Q2 2027');
	assert.deepEqual(now.issues[0].comments, ['The publisher gives no day: 2027-04-30 becomes Q2 2027.']);
});

test('a dry run shows the findings and calls GitHub for nothing', async (t) => {
	const there = world();
	const result = await run(repository(t, { 'a.py': 'model = "gpt-4-turbo"\n' }), there, { INPUT_DRY_RUN: 'true', INPUT_PULL_REQUEST: 'true' });
	assert.deepEqual(names(result), ['gpt-4-turbo']);
	assert.match(result.summary, /^Dry run: nothing is opened/);
	assert.ok(there.asked.every((url) => url.hostname === 'changedon.com'));
});

test('a labelled pull request never stands for an issue, and a title says ends again when the day moves ahead', async (t) => {
	const files = { 'a.py': 'model = "gpt-4o"\n' };
	const copied = world();
	await run(repository(t, files), copied);
	const body = copied.issues[0].body;
	const there = world({ issues: [{ number: 1, state: 'open', comments: [], title: 'mine', body, pull_request: {} }] });
	await run(repository(t, files), there);
	assert.equal(there.issues.length, 2);
	const late = world({ issues: [{ number: 1, state: 'open', comments: [], title: 'gpt-4o ended on 2026-12-01', body: body.replaceAll('2027-01-14', '2026-12-01') }] });
	await run(repository(t, files), late);
	assert.equal(late.issues[0].title, 'gpt-4o ends on 2027-01-14');
});

test('the issue of an end that left the files is closed, one someone opens again is theirs, and a new use is told', async (t) => {
	const there = world();
	const old = repository(t, { '.nvmrc': '20\n', 'a.js': "const model = 'gpt-4o';\n" });
	await run(old, there);
	const [node, model] = there.issues.map((issue) => issue.title);
	assert.deepEqual([node, model], ['Node.js 20 ended on 2026-04-30', 'gpt-4o ends on 2027-01-14']);
	there.issues.push({ number: 3, state: 'open', title: 'price', body: '<!-- changedon:price/openai/gpt-4o/input:1-2 -->', comments: [] });
	const fixed = repository(t, { '.nvmrc': '26\n', 'a.js': "const model = 'gpt-4o';\n" });
	const result = await run(fixed, there);
	assert.deepEqual(there.issues.map((issue) => issue.state), ['closed', 'open', 'open']);
	assert.deepEqual(result.opened, ['closed: #1 Node.js 20 ended on 2026-04-30']);
	assert.deepEqual(there.issues[0].comments, ['Closed: the files read no longer hold it.']);
	there.issues[0].state = 'open';
	await run(fixed, there);
	assert.equal(there.issues[0].state, 'open');
	there.issues[0].state = 'closed';
	await run(old, there);
	assert.deepEqual([there.issues.length, there.issues[3].title], [4, 'Node.js 20 ended on 2026-04-30']);
});

test('no issue is closed in doubt: a list or a file not read, another branch, a name left aside, a day withdrawn', async (t) => {
	const there = world();
	await run(repository(t, { 'a.js': "const model = 'gpt-4o';\n" }), there);
	const fixed = repository(t, { 'a.js': "const model = 'gpt-6-luna';\n" });
	await run(fixed, world({ issues: there.issues, unread: ['ia-retraits-modeles-openai'] }));
	const open = async (root, world_ = there, vars = {}) => {
		await run(root, world_, vars);
		assert.equal(there.issues[0].state, 'open');
	};
	await open(fixed, world({ issues: there.issues, main: 'other' }));
	await open(fixed, there, { INPUT_IGNORE: 'a.js' });
	await open(repository(t, { 'a.js': "// or openrouter\nconst model = 'gpt-4o';\n" }));
	await open(fixed, world({ issues: there.issues, scheduled: SCHEDULED.slice(1) }));
	for (const held of ["s.replace(/`/g, '');\nconst model = 'gpt-4o';\n", "const model = pick(['gpt-4o']);\n"]) await open(repository(t, { 'a.js': held }));
	const sparse = repository(t, { 'a.js': "const model = 'gpt-4o';\n", 'b.js': '' });
	fs.rmSync(path.join(sparse, 'a.js'));
	await open(sparse);
	const failing = world({ issues: there.issues, refuse: (method) => method === 'PATCH' });
	assert.match((await run(fixed, failing)).opened.join(), /^not closed: #1 .*502/);
	assert.deepEqual([there.issues[0].state, there.issues[0].comments], ['open', []]);
	await run(fixed, there);
	assert.equal(there.issues[0].state, 'closed');
});

test('a model in an examples folder or in a comment of several lines is not a call', async (t) => {
	const call = "const model = 'gpt-4o';\n";
	const told = async (name, text) => names(await run(repository(t, { [name]: text }), world()));
	assert.deepEqual(await told('examples/chat/a.js', call), []);
	assert.deepEqual(await told('src/evals/a.js', call), []);
	assert.deepEqual(await told('a.py', 'MODELS: tuple[Model, ...] = (\n    Model("openai:gpt-4o", n=1),\n)\n'), []);
	assert.deepEqual(await told('a.py', 'reply = create(\n    model="gpt-4o",\n)\n'), ['gpt-4o']);
	assert.deepEqual(await told('a.ts', `/*\nconst old = {\n${call}};\n*/\n`), []);
	assert.deepEqual(await told('a.ts', `/*\nold\n*/ ${call}`), ['gpt-4o']);
	assert.deepEqual(await told('a.go', `x := 1 /* old\n${call}*/\n`), []);
	for (const before of ["const files = 'src/**/*.ts';\n", '// src/**/*.ts\n', '/* never closed\n', '/* one line */\n', "url.replace(/\\/*$/, '');\n"]) assert.deepEqual(await told('a.ts', before + call), ['gpt-4o'], before);
	assert.deepEqual(await told('a.ts', `const files = 'src/**/*.ts';\n${call}/** says\n * more\n */\n`), ['gpt-4o']);
});

test('a version still written where it is not read keeps its issue, whatever the digits around', async (t) => {
	const there = world();
	const ci = (text) => repository(t, { '.nvmrc': '26\n', '.github/workflows/ci.yml': text });
	await run(ci('node-version: 20\n'), there);
	for (const text of ['node-version: [20, 26]\n', 'env:\n  NODE: v20\n']) {
		await run(ci(text), there);
		assert.equal(there.issues[0].state, 'open', text);
	}
	await run(ci('uses: a/b@ab20c4\nruns-on: ubuntu-20.04\nnode-version: 26\n'), there);
	assert.equal(there.issues[0].state, 'closed');
});

test('a new model that ends as early as the old one is not named', async (t) => {
	const ids = ['gpt-4o-mini-transcribe', 'gpt-4o-mini-transcribe-2025-12-15'].map((id) => ({ source: 'ia-openai-specification-api', id, date: '2027-02-26' }));
	for (const { id } of ids) {
		const there = world({ scheduled: ids });
		await run(repository(t, { 'a.js': `const model = '${id}';\n` }), there);
		assert.match(there.issues[0].body, /yours to choose/, id);
	}
});
