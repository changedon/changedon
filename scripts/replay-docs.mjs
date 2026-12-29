// Runs the commands of the README and of docs/ against changedon.com, as they are written.
// Usage: node scripts/replay-docs.mjs   exits 1 when one fails or answers something else than a result
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { blocks, DOCS, read, ROOT } from './docs.mjs';

/** Commands that set up another program rather than ask changedon.com something. */
const SETUP = /^(?:claude |\/plugin |pip install )/;

const commands = DOCS.flatMap((file) => {
	const shell = blocks(read(file), 'sh').flatMap((b) => b.trim().split('\n'));
	const steps = blocks(read(file), 'yaml').flatMap((b) => [...b.matchAll(/run: \|\n((?: {4}.*\n)+)/g)].map((m) => m[1].replace(/^ {4}/gm, '').trim()));
	return [...shell, ...steps].filter((c) => !SETUP.test(c)).map((command) => ({ file, command }));
});

/** Why the answer of a command is not a result, or null. */
function fault({ command }, { status, stdout, stderr }) {
	if (command.includes('jq -e')) return /^(?:true|false)$/.test(stdout.trim()) ? null : `answered ${stdout.slice(0, 200)}${stderr.slice(0, 200)}`;
	if (status !== 0) return `exit ${status}: ${stderr.slice(-300)}`;
	if (/ changedon check$|jq /.test(command)) return stdout.trim() && stdout.trim() !== 'null' ? null : 'answered nothing';
	try {
		const answer = JSON.parse(stdout);
		return answer.error ? `answered ${JSON.stringify(answer.error).slice(0, 200)}` : null;
	} catch {
		return `answered no JSON: ${stdout.slice(0, 200)}`;
	}
}

const run = (command) => spawnSync('bash', ['-c', command], { cwd: ROOT, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });

/** Runs a command again after a pause: the addresses of the runners share one limit of calls per 10 seconds. */
async function faultAfterRetries(entry) {
	for (let left = 3; ; left -= 1) {
		const why = fault(entry, run(entry.command));
		if (!why || !left) return why;
		await setTimeout(15_000);
	}
}

let failed = 0;
for (const entry of commands) {
	const why = await faultAfterRetries(entry);
	console.log(`${why ? 'FAIL' : 'ok  '} ${entry.file}: ${entry.command.split('\n')[0]}${why ? `\n     ${why}` : ''}`);
	if (why) failed += 1;
}
console.log(`${commands.length} commands, ${failed} failed`);
process.exit(failed || !commands.length ? 1 : 0);
