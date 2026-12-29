// Brings this repository to the published release: server.json from the official MCP registry,
// client/ from the npm package that entry names, and the tool table and the limit written in FACT_FILES from client/README.md.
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
	const out = [];
	if (npmVersion(server) !== client.version) out.push(`server.json names npm ${npmVersion(server)}, client/package.json says ${client.version}`);
	if (server.name !== client.mcpName) out.push(`server.json is ${server.name}, client/package.json says ${client.mcpName}`);
	for (const name of tools) if (!page.includes(`| \`${name}\` |`)) out.push(`docs/mcp.md does not list ${name}`);
	for (const [file, fact] of Object.entries(FACT_FILES)) {
		if (!fact.test(read(file))) out.push(`${file} lost its tool table or its limit line`);
		else if (read(file) !== withClientFacts(read(file), read('client/README.md'))) out.push(`${file} differs from client/README.md`);
	}
	return out;
}

/** Throws unless the bytes carry the sha512 integrity that npm publishes. */
export function verifyIntegrity(bytes, integrity) {
	const found = `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;
	if (found !== integrity) throw new Error(`npm package: ${found} instead of ${integrity}`);
}

async function get(url) {
	const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
	if (!r.ok) throw new Error(`${url} answered ${r.status}`);
	return r;
}

async function sync(root) {
	const { server } = await (await get(REGISTRY)).json();
	const { dist } = await (await get(`${NPM}/${npmVersion(server)}`)).json();
	const bytes = Buffer.from(await (await get(dist.tarball)).arrayBuffer());
	verifyIntegrity(bytes, dist.integrity);
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	try {
		fs.writeFileSync(path.join(tmp, 'p.tgz'), bytes);
		execFileSync('tar', ['-xzf', 'p.tgz'], { cwd: tmp });
		fs.rmSync(path.join(root, 'client'), { recursive: true, force: true });
		fs.cpSync(path.join(tmp, 'package'), path.join(root, 'client'), { recursive: true });
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
	fs.writeFileSync(path.join(root, 'server.json'), `${JSON.stringify(server, null, 2)}\n`);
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
