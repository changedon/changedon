// Brings this repository to the published release: server.json from the official MCP registry,
// client/ from the npm package that entry names, with the changes made here to client/src/check since the last release,
// the version of the Cursor plugin manifest from that entry, and the tool table and the limit written in FACT_FILES from client/README.md.
// Usage: node scripts/sync-release.mjs          writes the files, prints the npm version
//        node scripts/sync-release.mjs --check  reads the files only, exits 1 when two of them disagree
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY = 'https://registry.modelcontextprotocol.io/v0.1/servers/com.changedon%2Fchangedon/versions/latest';
const NPM = 'https://registry.npmjs.org/changedon';
const TABLE = /\| Tool \| Returns \|\n(?:\|.*\n)+/;
const LIMIT = /Limit: \d[^\n]*/;
/** Where the tool table or the limit of the client README is repeated. */
const FACT_FILES = { 'docs/mcp.md': TABLE, 'docs/api.md': LIMIT, 'llms-install.md': LIMIT };
/** Read by directories of Cursor plugins for the name, the version and the logo of the listing. */
const CURSOR_MANIFEST = '.cursor-plugin/plugin.json';

const npmVersion = (server) => server.packages.find((p) => p.registryType === 'npm').version;

/** The text of a page with the tool table and the limit line of the client README. */
export function withClientFacts(text, clientReadme) {
	const [table] = TABLE.exec(clientReadme) ?? [];
	const [limit] = LIMIT.exec(clientReadme) ?? [];
	if (!table || !limit) throw new Error('client/README.md has no tool table or no limit line');
	return text.replace(TABLE, () => table).replace(LIMIT, () => limit);
}

/** What disagrees between server.json, client/ and FACT_FILES; empty when all is aligned. */
export function mismatches(root) {
	const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
	const server = JSON.parse(read('server.json'));
	const client = JSON.parse(read('client/package.json'));
	const tools = JSON.parse(read('client/src/tools.json')).tools.map((t) => t.name);
	const page = read('docs/mcp.md');
	const cursor = JSON.parse(read(CURSOR_MANIFEST));
	const out = [];
	if (cursor.version !== server.version) out.push(`server.json is version ${server.version}, ${CURSOR_MANIFEST} says ${cursor.version}`);
	if (npmVersion(server) !== client.version) out.push(`server.json names npm ${npmVersion(server)}, client/package.json says ${client.version}`);
	if (server.name !== client.mcpName) out.push(`server.json is ${server.name}, client/package.json says ${client.mcpName}`);
	for (const name of tools) if (!page.includes(`| \`${name}\` |`)) out.push(`docs/mcp.md does not list ${name}`);
	for (const [file, fact] of Object.entries(FACT_FILES)) {
		if (!fact.test(read(file))) out.push(`${file} lost its tool table or its limit line`);
		else if (read(file) !== withClientFacts(read(file), read('client/README.md'))) out.push(`${file} differs from client/README.md`);
	}
	return out;
}

/** Sets the version of the Cursor plugin manifest, leaving its other fields as written. */
export function writeCursorVersion(root, version) {
	const file = path.join(root, CURSOR_MANIFEST);
	const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
	fs.writeFileSync(file, `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);
}

/** Throws unless the bytes carry the sha512 integrity that npm publishes. */
export function verifyIntegrity(bytes, integrity) {
	const found = `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;
	if (found !== integrity) throw new Error(`npm package: ${found} instead of ${integrity}`);
}

/** The files of a folder, by their path in it. */
function filesOf(folder) {
	if (!fs.existsSync(folder)) return new Map();
	const files = fs.readdirSync(folder, { recursive: true }).filter((f) => fs.statSync(path.join(folder, f)).isFile());
	return new Map(files.map((f) => [f, fs.readFileSync(path.join(folder, f), 'utf8')]));
}

/** The text that carries both changes made to `base`, or null when they touch the same lines. */
function mergedText(here, base, next) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-'));
	try {
		for (const [name, text] of Object.entries({ here, base, next })) fs.writeFileSync(path.join(folder, name), text);
		return execFileSync('git', ['merge-file', '-p', 'here', 'base', 'next'], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	} catch (error) {
		if (error.status > 0 && error.status < 128) return null;
		throw error;
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

/** What client/src/check holds for one file after a release: the text (undefined for no file), or `conflict`. */
function resolved(here, before, next) {
	if (here === before || here === next) return { text: next };
	if (before === next) return { text: here };
	const text = [here, before, next].includes(undefined) ? null : mergedText(here, before, next);
	return text === null ? { conflict: true } : { text };
}

/**
 * Puts the published package in client/. A file of client/src/check that differs from the release client/ came from was
 * changed here by a pull request: it stays as it is while npm leaves that file alone, and takes the change of npm with
 * its own when npm moves it too. Throws, before writing, when both changed the same lines. Returns the files that npm
 * does not have yet.
 */
export function replaceClient(root, { published, previous }) {
	const client = path.join(root, 'client');
	const check = path.join(client, 'src/check');
	const [here, before, next] = [check, path.join(previous, 'src/check'), path.join(published, 'src/check')].map(filesOf);
	const files = [...new Set([...here.keys(), ...before.keys(), ...next.keys()])].sort();
	const kept = files.map((file) => ({ file, npm: next.get(file), ...resolved(here.get(file), before.get(file), next.get(file)) }));
	const conflicts = kept.filter((k) => k.conflict).map((k) => k.file);
	if (conflicts.length) throw new Error(`client/src/check: changed here and on npm at the same lines, to settle by hand: ${conflicts.join(', ')}`);
	fs.rmSync(client, { recursive: true, force: true });
	fs.cpSync(published, client, { recursive: true });
	const ahead = kept.filter((k) => k.text !== k.npm);
	for (const { file, text } of ahead) {
		if (text === undefined) fs.rmSync(path.join(check, file), { force: true });
		else fs.writeFileSync(path.join(check, file), text);
	}
	return ahead.map((k) => k.file);
}

async function get(url) {
	const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
	if (!r.ok) throw new Error(`${url} answered ${r.status}`);
	return r;
}

async function unpack(version, folder) {
	const { dist } = await (await get(`${NPM}/${version}`)).json();
	const bytes = Buffer.from(await (await get(dist.tarball)).arrayBuffer());
	verifyIntegrity(bytes, dist.integrity);
	fs.mkdirSync(folder);
	fs.writeFileSync(path.join(folder, 'p.tgz'), bytes);
	execFileSync('tar', ['-xzf', 'p.tgz'], { cwd: folder });
	return path.join(folder, 'package');
}

async function sync(root) {
	const { server } = await (await get(REGISTRY)).json();
	const { version: present } = JSON.parse(fs.readFileSync(path.join(root, 'client/package.json'), 'utf8'));
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	try {
		const published = await unpack(npmVersion(server), path.join(tmp, 'published'));
		const previous = present === npmVersion(server) ? published : await unpack(present, path.join(tmp, 'previous'));
		const ahead = replaceClient(root, { published, previous });
		if (ahead.length) console.error(`Kept in client/src/check, not on npm yet: ${ahead.join(', ')}`);
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
	fs.writeFileSync(path.join(root, 'server.json'), `${JSON.stringify(server, null, 2)}\n`);
	writeCursorVersion(root, server.version);
	const clientReadme = fs.readFileSync(path.join(root, 'client/README.md'), 'utf8');
	for (const file of Object.keys(FACT_FILES)) {
		const target = path.join(root, file);
		fs.writeFileSync(target, withClientFacts(fs.readFileSync(target, 'utf8'), clientReadme));
	}
	return npmVersion(server);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
	const version = process.argv.includes('--check') ? null : await sync(root);
	const wrong = mismatches(root);
	if (wrong.length) {
		console.error(wrong.join('\n'));
		process.exit(1);
	}
	if (version) console.log(version);
}
