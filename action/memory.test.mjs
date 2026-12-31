// The whole action, as the job starts it, on repositories written by hand: nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WATCH = fileURLToPath(new URL('./watch.mjs', import.meta.url));
/** Loaded before the action: changedon.com has nothing dated, GitHub has no issue. */
const NOTHING_TO_TELL = `globalThis.fetch = async (address) => {
	const { hostname, pathname } = new URL(address);
	const scheduled = { scheduled: [], sources_read: [{ proof: { page: 'p' } }], sources_not_read: [], next_offset: null, cite: { text: 'OpenAI models (OpenAI), kept by ChangedOn' } };
	const rows = { readable: true, columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null };
	const value = hostname === 'changedon.com' ? { result: pathname.endsWith('list_scheduled_changes') ? scheduled : rows } : [];
	return { ok: true, status: 200, json: async () => value };
};`;

function folder(t) {
	const made = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(made, { recursive: true }));
	return made;
}

/** One job on a repository that holds these files, in a heap of so many megabytes. */
function job(t, files, megabytes) {
	const [root, aside] = [folder(t), folder(t)];
	for (const [name, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		fs.writeFileSync(path.join(root, name), text);
	}
	execFileSync('git', ['init', '-q'], { cwd: root });
	execFileSync('git', ['add', '-A'], { cwd: root });
	const [answers, summary] = [path.join(aside, 'answers.mjs'), path.join(aside, 'summary.md')];
	fs.writeFileSync(answers, NOTHING_TO_TELL);
	const env = { PATH: process.env.PATH, INPUT_ISSUE: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: root, GITHUB_STEP_SUMMARY: summary };
	const { status, stdout, stderr } = spawnSync(process.execPath, [`--max-old-space-size=${megabytes}`, '--import', pathToFileURL(answers).href, WATCH], { env, encoding: 'utf8' });
	return { status, stdout, stderr, summary: fs.existsSync(summary) ? fs.readFileSync(summary, 'utf8') : '' };
}

test('a repository of 108 MB is read in a heap of 48 MB', (t) => {
	const line = `const x = "${'a'.repeat(80)}";\n`;
	const large = line.repeat(Math.floor(900_000 / line.length));
	const { status, stderr, stdout } = job(t, Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`src/m${i}.ts`, large])), 48);
	assert.equal(status, 0, stderr.slice(-400));
	assert.doesNotMatch(stdout, /::(warning|error)::/);
	assert.match(stdout, /\b120 files\b/);
	assert.doesNotMatch(stdout, /Not read/);
});

test('the log and the summary of the job tell how many files are not read, and why', (t) => {
	const data = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`data/${i}.json`, '{}\n']));
	const { status, stdout, summary } = job(t, { ...data, 'a.py': 'x = 1\n', 'large.ts': 'a\n'.repeat(500_001), 'binary.py': 'a\0b' }, 256);
	const line = 'Not read: 501 files (data, in a folder of more than 500 JSON files), 1 file (binary), 1 file (over 1 MB).';
	assert.equal(status, 0);
	for (const told of [stdout, summary]) assert.equal(told.split('\n').filter((l) => l.startsWith('Not read')).join(), line);
});
