#!/usr/bin/env node
import { createInterface } from "node:readline";
import {
  FOLDED_TOOLS,
  TOOLS,
  VERSION,
  call,
  forward,
  parseArgs,
  toolName,
} from "../src/index.mjs";
import { runCheck } from "../src/check/cli.mjs";
import { runGitlab } from "../src/gitlab.mjs";
import { handle } from "../src/server.mjs";

const [command, ...rest] = process.argv.slice(2);

const USAGE = `changedon <tool> [key=value ...]   call a tool, print JSON (also --key value, or plain values in order)
changedon check [folder]           the public facts written in a git repository that changed, or will (changedon check --help)
changedon gitlab [folder]          the same in a GitLab CI/CD job, with issues and merge requests when asked (changedon gitlab --help)
changedon mcp                      MCP server on stdio (tools run on the changedon.com REST API)
changedon mcp --remote             MCP on stdio, relayed as is to https://changedon.com/mcp

tools: ${TOOLS.join(", ")}
example: changedon compare_source_days source=amf-psan from=2026-12-01 to=2026-12-09
example: changedon get_source_version amf-psan 2026-12-09
example: changedon search_changes scheme=cve id=CVE-2024-3400`;

const REPOSITORY_COMMANDS = { check: runCheck, gitlab: runGitlab };

if (Object.hasOwn(REPOSITORY_COMMANDS, command ?? "")) {
  REPOSITORY_COMMANDS[command](rest, { version: VERSION }).then((code) => {
    process.exitCode = code;
  });
} else if (command === "mcp") {
  const answer = rest.includes("--remote") ? forward : handle;
  let queue = Promise.resolve();
  createInterface({ input: process.stdin }).on("line", (line) => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      for (const reply of await answer(message))
        process.stdout.write(`${JSON.stringify(reply)}\n`);
    });
  });
} else if (
  TOOLS.includes(toolName(command)) ||
  FOLDED_TOOLS.includes(toolName(command))
) {
  Promise.resolve()
    .then(() => call(command, parseArgs(command, rest)))
    .then(
      (answer) => console.log(JSON.stringify(answer, null, 2)),
      (error) => {
        console.error(error.message);
        process.exit(1);
      },
    );
} else {
  console.log(USAGE);
  process.exit(command ? 2 : 0);
}
