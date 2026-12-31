# ChangedOn

Claude reads the official value in force before writing it in your code: a minimum wage, a tax or VAT rate, a central bank rate, a public holiday, an AI model name, a runtime version.

## What it holds

- The skill `official-values`: read a value, mark it with a comment on its line, check the ones a repository already holds, and fix an issue opened by the ChangedOn action.
- The `changedon` MCP server, `https://changedon.com/mcp`. It only reads, and needs no key and no account.

## Try it

- "Add the French minimum wage to this payroll module."
- "Is the ECB deposit rate in this file still the one in force?"
- "Which AI models and runtime versions of this repository will end soon?"

Each answer gives the value, the day it runs from, and the page to cite.

## What it sends

The server receives the words, values and names that Claude looks up, never your files. The check of a repository runs on your machine with the npm package `changedon` (Node.js 18.11 or later), and sends only the names it looks up. See the [privacy policy](https://changedon.com/privacy/).

## Help

[Open an issue](https://github.com/changedon/changedon/issues), in English or French.
