import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mismatches, verifyIntegrity, withClientFacts } from './sync-release.mjs';

const CLIENT = '# c\n\nLimit: 1000 calls per hour.\n\n| Tool | Returns |\n| --- | --- |\n| `a` | One |\n| `b` | Two |\n\nEnd\n';

function repository({ npm = '0.1.10', client = '0.1.10', mcp = CLIENT, api = 'Limit: 1000 calls per hour.\n' } = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-'));
	fs.mkdirSync(path.join(root, 'client/src'), { recursive: true });
	const write = (f, v) => fs.writeFileSync(path.join(root, f), typeof v === 'string' ? v : JSON.stringify(v));
	write('server.json', { name: 'com.x/x', packages: [{ registryType: 'npm', version: npm }] });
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
