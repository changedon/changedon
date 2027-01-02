import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mismatches, replaceClient, verifyIntegrity, withClientFacts, writeCursorVersion } from './sync-release.mjs';

const CLIENT = '# c\n\nLimit: 1000 calls per hour.\n\n| Tool | Returns |\n| --- | --- |\n| `a` | One |\n| `b` | Two |\n\nEnd\n';

function repository({ npm = '0.1.10', client = '0.1.10', mcp = CLIENT, api = 'Limit: 1000 calls per hour.\n', cursor = '1.2.0' } = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-'));
	fs.mkdirSync(path.join(root, 'client/src'), { recursive: true });
	const write = (f, v) => fs.writeFileSync(path.join(root, f), typeof v === 'string' ? v : JSON.stringify(v));
	write('server.json', { name: 'com.x/x', version: '1.2.0', packages: [{ registryType: 'npm', version: npm }] });
	fs.mkdirSync(path.join(root, '.cursor-plugin'));
	write('.cursor-plugin/plugin.json', { name: 'x', version: cursor, logo: 'icon.png' });
	write('client/package.json', { version: client, mcpName: 'com.x/x' });
	write('client/src/tools.json', { tools: [{ name: 'a' }, { name: 'b' }] });
	write('client/README.md', CLIENT);
	fs.mkdirSync(path.join(root, 'docs'));
	write('docs/mcp.md', mcp);
	write('docs/api.md', api);
	write('llms-install.md', 'Limit: 1000 calls per hour.\n');
	return root;
}

test('an aligned repository has no mismatch; another version or a missing tool is one', () => {
	assert.deepEqual(mismatches(repository()), []);
	assert.match(mismatches(repository({ npm: '0.1.9' })).join(), /server\.json names npm 0\.1\.9/);
	assert.match(mismatches(repository({ mcp: CLIENT.replace('| `b` | Two |\n', '') })).join(), /does not list b/);
	assert.match(mismatches(repository({ api: 'Limit: 120 calls.\n' })).join(), /docs\/api\.md differs/);
	assert.match(mismatches(repository({ api: 'No limit here.\n' })).join(), /docs\/api\.md lost/);
	assert.match(mismatches(repository({ cursor: '1.1.9' })).join(), /plugin\.json says 1\.1\.9/);
});

test('a release moves the version of the Cursor manifest and keeps its other fields', () => {
	const root = repository({ cursor: '1.1.9' });
	writeCursorVersion(root, '1.2.0');
	assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.cursor-plugin/plugin.json'), 'utf8')), { name: 'x', version: '1.2.0', logo: 'icon.png' });
	assert.deepEqual(mismatches(root), []);
});

test('the Cursor manifest names the server and a logo the repository holds', () => {
	const manifest = JSON.parse(fs.readFileSync(new URL('../.cursor-plugin/plugin.json', import.meta.url), 'utf8'));
	assert.equal(manifest.displayName, 'ChangedOn');
	assert.ok(fs.existsSync(new URL(`../${manifest.logo}`, import.meta.url)), manifest.logo);
});

test('the table and the limit come from the client, the rest of the text stays', () => {
	const old = 'Intro\n\nLimit: 120 calls.\n\n| Tool | Returns |\n| --- | --- |\n| `a` | Old |\n\n## REST\n';
	assert.equal(withClientFacts(old, CLIENT), 'Intro\n\nLimit: 1000 calls per hour.\n\n| Tool | Returns |\n| --- | --- |\n| `a` | One |\n| `b` | Two |\n\n## REST\n');
	assert.throws(() => withClientFacts(old, 'nothing'));
});

test('a package whose bytes are not the published ones is refused', () => {
	assert.throws(() => verifyIntegrity(Buffer.from('x'), 'sha512-nope'), /instead of/);
});

test('the .mcp.json at the root names the remote server.json declares', () => {
	const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
	const remote = read('server.json').remotes.find((r) => r.type === 'streamable-http').url;
	assert.deepEqual(read('.mcp.json'), { mcpServers: { changedon: { url: remote } } });
});

/** A package folder with one file outside the check and the given files in it. */
function packaged(root, name, version, check) {
	const folder = path.join(root, name);
	fs.mkdirSync(path.join(folder, 'src/check'), { recursive: true });
	fs.writeFileSync(path.join(folder, 'package.json'), version);
	for (const [file, text] of Object.entries(check)) fs.writeFileSync(path.join(folder, 'src/check', file), text);
	return folder;
}

function released({ here, previous, published }) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'client-'));
	packaged(root, 'client', 'old', here);
	const ahead = replaceClient(root, { previous: packaged(root, 'previous', 'old', previous), published: packaged(root, 'published', 'new', published) });
	const check = path.join(root, 'client/src/check');
	return { ahead, version: fs.readFileSync(path.join(root, 'client/package.json'), 'utf8'), check: Object.fromEntries(fs.readdirSync(check).map((f) => [f, fs.readFileSync(path.join(check, f), 'utf8')])) };
}

test('a file of the check changed or added here since the last release stays, the others follow npm', () => {
	const found = released({ here: { 'a.mjs': '2', 'b.mjs': '1', 'new.mjs': '1' }, previous: { 'a.mjs': '1', 'b.mjs': '1' }, published: { 'a.mjs': '1', 'b.mjs': '2' } });
	assert.deepEqual(found, { ahead: ['a.mjs', 'new.mjs'], version: 'new', check: { 'a.mjs': '2', 'b.mjs': '2', 'new.mjs': '1' } });
});

test('a check not changed here follows npm, with the files npm adds and takes away', () => {
	assert.deepEqual(released({ here: { 'a.mjs': '1', 'gone.mjs': '1' }, previous: { 'a.mjs': '1', 'gone.mjs': '1' }, published: { 'a.mjs': '2', 'added.mjs': '1' } }), { ahead: [], version: 'new', check: { 'a.mjs': '2', 'added.mjs': '1' } });
});

test('a file taken away here does not come back, one that npm has published too is no longer ahead', () => {
	assert.deepEqual(released({ here: { 'a.mjs': '2' }, previous: { 'a.mjs': '1', 'old.mjs': '1' }, published: { 'a.mjs': '2', 'old.mjs': '1' } }), { ahead: ['old.mjs'], version: 'new', check: { 'a.mjs': '2' } });
});

const LINES = 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n';

test('a file changed here takes the change npm makes to it, release after release, and keeps its own', () => {
	const mine = LINES.replace('one', 'ONE');
	const first = released({ here: { 'a.mjs': mine }, previous: { 'a.mjs': LINES }, published: { 'a.mjs': LINES.replace('seven', 'SEVEN') } });
	assert.deepEqual(first, { ahead: ['a.mjs'], version: 'new', check: { 'a.mjs': mine.replace('seven', 'SEVEN') } });
	const second = released({ here: first.check, previous: { 'a.mjs': LINES.replace('seven', 'SEVEN') }, published: { 'a.mjs': LINES.replace('seven', 'SEVEN').replace('four', 'FOUR') } });
	assert.deepEqual(second.check, { 'a.mjs': 'ONE\ntwo\nthree\nFOUR\nfive\nsix\nSEVEN\n' });
	const third = released({ here: second.check, previous: { 'a.mjs': 'one\ntwo\nthree\nFOUR\nfive\nsix\nSEVEN\n' }, published: second.check });
	assert.deepEqual(third.ahead, []);
});

test('the same lines changed here and on npm stop the release and leave client/ as it was', () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'client-'));
	packaged(root, 'client', 'old', { 'a.mjs': LINES.replace('four', 'mine'), 'gone.mjs': LINES.replace('one', 'mine') });
	const sides = { previous: packaged(root, 'previous', 'old', { 'a.mjs': LINES, 'gone.mjs': LINES }), published: packaged(root, 'published', 'new', { 'a.mjs': LINES.replace('four', 'theirs') }) };
	assert.throws(() => replaceClient(root, sides), /to settle by hand: a\.mjs, gone\.mjs$/);
	assert.equal(fs.readFileSync(path.join(root, 'client/package.json'), 'utf8'), 'old');
	assert.equal(fs.readFileSync(path.join(root, 'client/src/check/a.mjs'), 'utf8'), LINES.replace('four', 'mine'));
});
