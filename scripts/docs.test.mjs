import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { anchors, blocks, DOCS, links, read, ROOT } from './docs.mjs';

const LINKING = [...DOCS, 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'llms-install.md', 'client/README.md', 'client/src/check/sarif.mjs', 'python/changedon/README.md'];

/** What a link of a page points to and is not there; null for another site or a target that exists. */
function dead(file, target) {
	if (/^[a-z]+:/.test(target)) return null;
	const [to, anchor] = target.split('#');
	const aim = target.startsWith('/') ? to.slice(1) || 'README.md' : to ? path.posix.join(path.posix.dirname(file), to) : file;
	if (!fs.existsSync(path.join(ROOT, aim))) return `${file}: ${target}`;
	return anchor && !anchors(read(aim)).has(anchor) ? `${file}: ${target}` : null;
}

test('the README is read in a minute: 150 lines at most', () => {
	assert.ok(read('README.md').split('\n').length <= 151);
});

test('every link to a file or an anchor of this repository leads somewhere', () => {
	assert.deepEqual(LINKING.flatMap((file) => links(read(file)).map((target) => dead(file, target))).filter(Boolean), []);
	assert.equal(dead('README.md', 'docs/action.md#nowhere'), 'README.md: docs/action.md#nowhere');
	assert.equal(dead('docs/api.md', 'LICENSE'), 'docs/api.md: LICENSE');
});

test('the anchors that published packages and other repositories cite stay in the README', () => {
	const kept = anchors(read('README.md'));
	assert.deepEqual(['github-action', 'mark-a-fact', 'mcp-server'].filter((a) => !kept.has(a)), []);
});

test('each workflow names the same version of the action', () => {
	const versions = DOCS.flatMap((file) => [...read(file).matchAll(/changedon\/changedon@(\S+)/g)].map((m) => m[1]));
	assert.ok(versions.length >= 4);
	assert.equal(new Set(versions).size, 1, versions.join(', '));
});

test('docs/action.md gives the workflow of the README, and the same one with issues alone', () => {
	const [workflow] = blocks(read('README.md'), 'yaml');
	const [alone, same] = blocks(read('docs/action.md'), 'yaml').map((b) => b.replace(/^# .*\n/, ''));
	assert.equal(same, workflow);
	assert.equal(`${alone.replace('contents: read\n  issues: write', 'contents: write\n  issues: write\n  pull-requests: write')}        with:\n          pull-request: true\n`, workflow);
});

test('the table of inputs is the one of action.yml, defaults included', () => {
	const inputs = read('action.yml').split(/^inputs:\n/m)[1].split(/^\w/m)[0];
	const declared = [...inputs.matchAll(/^ {2}([\w-]+):\n(?: {4}.*\n)*? {4}default: (.*)$/gm)].map(([, name, value]) => [name, value.replace(/^"|"$/g, '')]);
	const rows = read('docs/action.md').split('## Inputs')[1].split('\n## ')[0];
	const written = [...rows.matchAll(/^\| `([\w-]+)` \| (.*?) ?\|/gm)].map(([, name, value]) => [name, value.replace(/`/g, '').replace('the token of the job', '${{ github.token }}')]);
	assert.ok(declared.length >= 13);
	assert.deepEqual(written.sort(), declared.sort());
});

test('each command and address names a tool and arguments that exist', () => {
	const tools = new Map(JSON.parse(read('client/src/tools.json')).tools.map((t) => [t.name, Object.keys(t.inputSchema.properties ?? {})]));
	const calls = DOCS.flatMap((file) => {
		const code = ['sh', 'yaml'].flatMap((l) => blocks(read(file), l)).join('\n');
		return [
			...[...code.matchAll(/npx -y changedon (\w+_\w+)(.*)/g)].map(([, tool, rest]) => [tool, [...rest.matchAll(/ (\w+)=/g)].map((m) => m[1])]),
			...[...read(file).matchAll(/changedon\.com\/api\/v1\/(\w+)\?([^"\s)]*)/g)].map(([, tool, query]) => [tool, [...new URLSearchParams(query).keys()]]),
		];
	});
	assert.ok(calls.length >= 11, `${calls.length} calls`);
	assert.deepEqual(calls.filter(([tool, args]) => !tools.has(tool) || args.some((a) => !tools.get(tool).includes(a))), []);
});
