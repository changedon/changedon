<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="ChangedOn" src=".github/assets/logo-light.svg" width="300">
  </picture>
</h1>

ChangedOn reads public registers and official values each day, week or month, and tells what changed, on which day, and what was there before. Its [GitHub action](#github-action) warns you when your code still holds the old value, or names an AI model or a software version near its end.

| Day | Register | What changed |
| --- | --- | --- |
| 24 December 2026 | [CISA exploited vulnerabilities](https://changedon.com/us-cisa-vulnerabilites-exploitees/2026-12-24/) | 4 rows added |
| 23 December 2026 | [ECB deposit facility rate](https://changedon.com/bce-taux-directeurs-dates/) | 2.75 %, before 2.5 % |
| 11 December 2026 | [FDA drug shortages](https://changedon.com/sante-fda-penuries/2026-12-11/) | Doxercalciferol injections of Sanofi-Aventis removed |
| 1 December 2026 | [French minimum wage](https://changedon.com/fr-insee-smic-horaire-brut/) | EUR 12.51 an hour, before EUR 12.31 |

It keeps each version of more than 4,000 lists: licences, recalls, medicine shortages, new laws, interest rates, minimum wages, retirement dates of AI models. Each version has a proof page with the day it was read and its SHA-256 ([example](https://changedon.com/proof/b53bc03d611269e3a00f81e78d5aa9ba6ffa98403130b4ddb22f151d2f693b98/)). Reading is free within [these limits](docs/api.md#limits), with no key and no account.

To be told of a change, with nothing to install:

- **For a whole list**, open its page from the [lists kept](https://changedon.com/sources/) and take the RSS feed of its changes.
- **For a company, a word or an identifier** in all the lists, by email: [changedon.com/alerts](https://changedon.com/alerts/).

[![npm](https://img.shields.io/npm/v/changedon)](https://www.npmjs.com/package/changedon)
[![PyPI](https://img.shields.io/pypi/v/changedon)](https://pypi.org/project/changedon/)
[![check](https://github.com/changedon/changedon/actions/workflows/check.yml/badge.svg)](https://github.com/changedon/changedon/actions/workflows/check.yml)
[![licence](https://img.shields.io/github/license/changedon/changedon)](LICENSE)

[Website](https://changedon.com) | [Status](https://changedon.com/status/) | [Who publishes it](https://changedon.com/about/)

## Try it

Is the deposit rate of the European Central Bank still 4 %? Open [the answer in a browser](https://changedon.com/api/v1/check_reference_value?reference=ecb-deposit-facility-rate&value=4.00), or in a terminal with Node.js 18 or later:

```sh
npx -y changedon check_reference_value reference=ecb-deposit-facility-rate value=4.00
```

The answer on 22 December 2026, shortened (`believed` is the value you gave):

```json
{
  "name": "ECB deposit facility rate",
  "publisher": "European Central Bank",
  "value": "2.5",
  "since": "2026-09-16",
  "next": { "value": "2.75", "from": "2026-12-23" },
  "believed": { "value": "4", "matches": false }
}
```

## GitHub action

For a repository that holds code. Create the file `.github/workflows/public-facts.yml` with this text and commit it:

```yaml
on:
  schedule:
    - cron: "40 9 * * 1"
  workflow_dispatch:
permissions:
  contents: write
  issues: write
  pull-requests: write
concurrency: public-facts
jobs:
  public-facts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: changedon/changedon@v1.0.3
        with:
          pull-request: true
```

Then tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General. It runs every Monday at 09:40 UTC. To try it now: Actions tab, `public-facts.yml`, "Run workflow".

- **An issue** for an AI model or a software version it recognises by its name (`gpt-4o` in code, Node.js in `.nvmrc`, `engines`, a Dockerfile or a workflow), 180 days before its end: "gpt-4o is retired on 2027-01-14", the file and line, the replacement ([example](https://github.com/changedon/model-retirement-alert/issues/2)).
- **A pull request** for a number that carries a mark <a id="mark-a-fact"></a>on its line: `const MIN_WAGE = 12.71; // changedon: gb-minimum-wage`. It opens when the new value is announced, and stays a draft until the day it takes effect ([example](https://github.com/changedon/marked-value-update/pull/2)). [Names of the minimum wages](https://changedon.com/api/v1/check_reference_value?reference=minimum%20wage), [how to mark](docs/action.md#mark-a-fact).
- **Nothing** when nothing changed: the page of the run says "Nothing to tell". It never writes on your main branch, and merges nothing unless [you ask for it](docs/action.md#let-it-merge-by-itself).

Issues alone need [fewer permissions](docs/action.md#the-workflow). Your code stays on GitHub: the action sends changedon.com the names of the public lists and marks to look up, [never a file, a path or a number of yours](docs/action.md#what-leaves-the-runner).

[All it recognises, inputs, permissions, automatic merge](docs/action.md). The same check runs [on Jenkins, on GitLab and from the command line](docs/action.md#anywhere-else).

## Use cases

Each one has its commands and a template repository to copy.

- [A model you call is about to be retired](docs/use-cases.md#a-model-you-call-is-about-to-be-retired): the dates of OpenAI, Claude and Gemini models.
- [A vulnerability enters the CISA list of exploited ones](docs/use-cases.md#a-vulnerability-enters-the-cisa-list-of-exploited-ones): an issue in your repository when the catalog changes.
- [Your runtime reaches its end of support](docs/use-cases.md#your-runtime-reaches-its-end-of-support): Node.js, Python, AWS Lambda, Linux distributions.
- [An official value is written in your code](docs/use-cases.md#an-official-value-is-written-in-your-code): a build that fails when it is no longer in force.
- [A firm says it is licensed](docs/use-cases.md#a-firm-says-it-is-licensed): every licence register and warning list of its sector.
- [An open data set changes its columns](docs/use-cases.md#an-open-data-set-changes-its-columns): the columns added and removed.
- [An agent answers with a value it learned months ago](docs/use-cases.md#an-agent-answers-with-a-value-it-learned-months-ago): connect it to the MCP server, or to LangChain.
- [A register changed and you want the rows](docs/use-cases.md#a-register-changed-and-you-want-the-rows): the rows added, modified and removed, in a Python notebook.

## MCP server, API and packages <a id="mcp-server"></a>

- **MCP server**, for AI assistants: `https://changedon.com/mcp`. [Set it up in your client](docs/mcp.md), or see it [on Glama](https://glama.ai/mcp/servers/changedon/changedon).
- **REST API**: the same tools over HTTP GET. [Calls, limits and data files](docs/api.md)
- **npm**: `npx -y changedon`, the command line, the JavaScript client and a local MCP server. [client/README.md](client/README.md)
- **Python**: `pip install changedon`, with tools for LangChain and LlamaIndex. [Python](docs/api.md#python)

## Licence, citing, contributing

- The client and the examples are under the MIT licence ([LICENSE](LICENSE)). Each source stays under the licence of its publisher, named on the page of the source.
- To cite a fact, give the page that shows the change: its address is in the `cite` field of each full answer. To cite the whole data set: [CITATION.cff](CITATION.cff).
- A register to add, a wrong row, a bug: [open an issue](https://github.com/changedon/changedon/issues/new/choose). To change this repository: [CONTRIBUTING.md](CONTRIBUTING.md). A security problem: [SECURITY.md](SECURITY.md).
