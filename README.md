<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="ChangedOn" src=".github/assets/logo-light.svg" width="300">
  </picture>
</h1>

ChangedOn reads public registers and official values each day, week or month, and tells what changed, on which day, and what was there before.

| Day | Register | What changed |
| --- | --- | --- |
| 24 December 2026 | [CISA exploited vulnerabilities](https://changedon.com/us-cisa-vulnerabilites-exploitees/2026-12-24/) | 4 rows added |
| 23 December 2026 | [ECB deposit facility rate](https://changedon.com/bce-taux-directeurs-dates/) | 2.75 %, before 2.5 % |
| 11 December 2026 | [FDA drug shortages](https://changedon.com/sante-fda-penuries/2026-12-11/) | Doxercalciferol injections of Sanofi-Aventis removed |
| 1 December 2026 | [French minimum wage](https://changedon.com/fr-insee-smic-horaire-brut/) | EUR 12.51 an hour, before EUR 12.31 |

It keeps each version of more than 4,000 lists: licences, recalls, medicine shortages, new laws, interest rates, minimum wages, retirement dates of AI models. Every version has its SHA-256 and a proof page. No key, no account.

[![npm](https://img.shields.io/npm/v/changedon)](https://www.npmjs.com/package/changedon)
[![PyPI](https://img.shields.io/pypi/v/changedon)](https://pypi.org/project/changedon/)
[![check](https://github.com/changedon/changedon/actions/workflows/check.yml/badge.svg)](https://github.com/changedon/changedon/actions/workflows/check.yml)
[![licence](https://img.shields.io/github/license/changedon/changedon)](LICENSE)

[Website](https://changedon.com) | [Lists kept](https://changedon.com/sources/) | [Status](https://changedon.com/status/)

## Try it

Is the deposit rate of the European Central Bank still 4 %?

```sh
npx -y changedon check_reference_value reference=ecb-deposit-facility-rate value=4.00
```

The answer on 22 December 2026, shortened:

```json
{
  "name": "ECB deposit facility rate",
  "publisher": "European Central Bank",
  "value": "2.5",
  "since": "2026-09-16",
  "next": { "value": "2.75", "from": "2026-12-23" },
  "believed": { "value": "4", "matches": false },
  "proof": { "sha256": "ec9286fa80ceb245d5e96967d28549c58fe3865b7153d97e1e0fcb672b06bcbf" }
}
```

## GitHub action

It finds the public facts written in your repository, and tells you when their publisher changes one or sets the day it ends. Copy this file, commit it, then start it from the Actions tab or wait for Monday:

```yaml
# .github/workflows/public-facts.yml
on:
  schedule:
    - cron: "40 9 * * 1"
  workflow_dispatch:
permissions:
  contents: read
  issues: write
concurrency: public-facts
jobs:
  public-facts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: changedon/changedon@v1.0.3
```

- **An issue** for a name it knows on sight, such as `gpt-4o`, `node:22` or `postgres:13`: 180 days before its end, with the file, the line and the proof page.
- **A line in the job summary** for a number you marked, such as `const SMIC = 12.31; // changedon: fr-smic-hourly-gross`: the old value, the new one and the day. <a id="mark-a-fact"></a>[How to mark](docs/action.md#mark-a-fact)
- **A pull request** with that correction, only once you [turn it on](docs/action.md#mark-a-fact). Nothing merges by itself unless you [ask for it](docs/action.md#let-it-merge-by-itself).

[Everything it reads, its inputs, its permissions and its limits](docs/action.md). The same reading runs [on Jenkins, on GitLab (on trial) and from the command line](docs/action.md#anywhere-else).

## Use cases

- [A model you call is about to be retired](docs/use-cases.md#a-model-you-call-is-about-to-be-retired): the dates of OpenAI, Claude and Gemini models.
- [A vulnerability enters the CISA list of exploited ones](docs/use-cases.md#a-vulnerability-enters-the-cisa-list-of-exploited-ones): an issue when the catalog changes.
- [Your runtime reaches its end of support](docs/use-cases.md#your-runtime-reaches-its-end-of-support): Node.js, Python, AWS Lambda, Linux distributions.
- [An official value is written in your code](docs/use-cases.md#an-official-value-is-written-in-your-code): a build that fails when it is no longer in force.
- [A firm says it is licensed](docs/use-cases.md#a-firm-says-it-is-licensed): every licence register and warning list of its sector.
- [An open data set changes its columns](docs/use-cases.md#an-open-data-set-changes-its-columns): the columns added and removed.
- [An agent answers with a value it learned months ago](docs/use-cases.md#an-agent-answers-with-a-value-it-learned-months-ago): the tools to give it.
- [A register changed and you want the rows](docs/use-cases.md#a-register-changed-and-you-want-the-rows): one line per row, in a notebook.

## MCP server, API and packages <a id="mcp-server"></a>

- **MCP server**: `https://changedon.com/mcp`. [Set it up in your client](docs/mcp.md), or see it [on Glama](https://glama.ai/mcp/servers/changedon/changedon).
- **REST API**: the same tools over HTTP GET. [Calls, limits and data files](docs/api.md)
- **npm**: `npx -y changedon`, the command line, the JavaScript client and a local MCP server. [client/README.md](client/README.md)
- **Python**: `pip install changedon`, with tools for LangChain and LlamaIndex. [Python](docs/api.md#python)

## Licence, citing, contributing

- The client and the examples are under the MIT licence ([LICENSE](LICENSE)). Each source stays under the licence of its publisher, named on the page of the source.
- To cite a fact, give the address in the `cite` field of the answer: the page that shows the change. To cite the whole data set: [CITATION.cff](CITATION.cff).
- A register to add, a wrong row, a bug: [open an issue](https://github.com/changedon/changedon/issues/new/choose). To change this repository: [CONTRIBUTING.md](CONTRIBUTING.md). A security problem: [SECURITY.md](SECURITY.md).
