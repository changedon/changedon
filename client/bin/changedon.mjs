#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { TOOLS, call, forward } from '../src/index.mjs';

const [command, ...rest] = process.argv.slice(2);

const USAGE = `changedon <tool> [key=value ...]   call a tool, print JSON
changedon mcp                      MCP server on stdio (bridge to https://changedon.com/mcp)

tools: ${TOOLS.join(', ')}
example: changedon changes_between source=amf-psan from=2026-12-01 to=2026-12-09`;

if (command === 'mcp') {
	let queue = Promise.resolve();
	createInterface({ input: process.stdin }).on('line', (line) => {
		if (!line.trim()) return;
		queue = queue.then(async () => {
			let message;
			try {
				message = JSON.parse(line);
			} catch {
				return;
			}
			for (const answer of await forward(message)) process.stdout.write(`${JSON.stringify(answer)}\n`);
		});
	});
} else if (TOOLS.includes(command)) {
	const args = Object.fromEntries(rest.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
	call(command, args).then(
		(answer) => console.log(JSON.stringify(answer, null, 2)),
		(error) => {
			console.error(error.message);
			process.exit(1);
		}
	);
} else {
	console.log(USAGE);
	process.exit(command ? 2 : 0);
}
