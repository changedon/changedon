# For coding agents

Claude Code, Cursor, GitHub Copilot, Codex, Gemini CLI and Cline write code from what they learned months ago. These commands and files let them read the official value in force, mark it, and check a repository. No key, no account.

## A rule in your repository

Copy this block:

```md
## Official values

When you add or change an official number (a minimum wage, a tax rate or threshold, a central bank rate), an AI model or a runtime version, check it with [changedon](https://github.com/changedon/changedon):

- Read a number: `npx -y changedon check_reference_value reference="<words>"` gives the value in force, the day it runs from, the next one when it is dated, and the page to cite.
- Mark it in a comment on its line, with the `reference` of that answer: `// changedon: ecb-deposit-facility-rate`. Only the published number itself: not a rounded one, nor 0.20 for 20 %.
- When no reference fits, take the number from its publisher and write the address in the comment.
- An AI model or a runtime version needs no reference and no comment.
- Then run `npx -y changedon check`: it lists the marked numbers, AI models and runtime versions of the repository that changed or will end. It sends the names it looks up, never your files.
```

| Agent | File |
| --- | --- |
| Codex, Cursor, GitHub Copilot, Devin Desktop (formerly Windsurf), Cline | `AGENTS.md` |
| Claude Code | `AGENTS.md`, or `CLAUDE.md` when the repository has one: Claude Code then reads that file alone |
| Gemini CLI | `GEMINI.md`, or `AGENTS.md` once `context.fileName` names it in `.gemini/settings.json` |
| GitHub Copilot | `.github/copilot-instructions.md` works too |

Cursor also takes it as a rule that applies when it is relevant, `.cursor/rules/official-values.mdc`. Put these lines before the block:

```yaml
---
description: Adding or changing an official value (minimum wage, tax rate, central bank rate, AI model, runtime version)
alwaysApply: false
---
```

With [the GitHub action](action.md), `agent-rules: true` proposes the block in a pull request, once. It writes nothing without that line, and closing the pull request says no. In the version after 1.0.4.

## The Claude Code plugin

It holds one skill, `official-values`, and the MCP server:

```text
/plugin marketplace add changedon/changedon
/plugin install changedon@changedon
```

The skill is a plain file, [SKILL.md](../plugin/skills/official-values/SKILL.md): another agent that reads skills can take it from there, with [the MCP server](mcp.md).

## Without a server

Every tool runs from a terminal with Node.js 18.11 or later, and prints JSON:

```sh
npx -y changedon check_reference_value reference=ecb-deposit-facility-rate value=2.5
npx -y changedon check_reference_value reference="minimum wage"
npx -y changedon get_source_rows source=fin-support-nodejs column=isEol value=false
npx -y changedon list_scheduled_changes topic=ai-models
```

A sandbox that cannot write to the npm cache needs `npm_config_cache=/tmp/npm-cache` before `npx`.

In the first answer, read `value` (in force), `since`, `next` (when the publisher has dated it), `believed.matches` (whether 2.5 is still right) and `cite.url`. When words fit several references, `references` lists them: call again with one `reference`.

## Check a repository

```sh
npx -y changedon check --format json
```

| Key | |
| --- | --- |
| `findings` | One entry per fact: `fact`, `name`, `publisher`, `ends`, `old`, `new` (`null` when the publisher names no replacement), `from`, `announced`, `days`, `page`, `proof`, `gesture`, `places` (`path`, `line`), `title`, `body` |
| `aside` | What was found and left as it is, with the `reason` |
| `right` | How many marked values are up to date |
| `filesRead`, `within` | The files read, and how many days ahead it looked |
| `errors` | What could not be read at changedon.com. When it is not empty, no finding does not mean that all is right |

| Exit code | |
| --- | --- |
| 0 | It ran, whether or not there is something to tell |
| 1 | With `--fail-on-finding`: there is something to tell. With `--fail-on-error`: changedon.com could not be read |
| 2 | A wrong option, or no git repository |

A tool called by its name exits with 0 and prints its answer, or with 1 and says why on the standard error.

## Connect the MCP server

One line for each client: [MCP server](mcp.md).
