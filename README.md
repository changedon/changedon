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

It keeps each version of more than 4,000 lists: licences, recalls, medicine shortages, new laws, interest rates, minimum wages, retirement dates of AI models. Every version has its SHA-256 and a proof page. When a list was read only once, the answer says so: no change observed yet.

[![npm](https://img.shields.io/npm/v/changedon)](https://www.npmjs.com/package/changedon)
[![PyPI](https://img.shields.io/pypi/v/changedon)](https://pypi.org/project/changedon/)
[![check](https://github.com/changedon/changedon/actions/workflows/check.yml/badge.svg)](https://github.com/changedon/changedon/actions/workflows/check.yml)
[![licence](https://img.shields.io/github/license/changedon/changedon)](LICENSE)

[Website](https://changedon.com) | [Lists kept](https://changedon.com/sources/) | [MCP server](#mcp-server) | [REST API](#rest-api) | [Python](#python) | [GitHub action](#github-action) | [Status](https://changedon.com/status/)

OpenAI, Claude and Gemini API prices, with their changes over 30 days: https://changedon.com/ai-api-prices/

GPT-4o leaves the OpenAI API on 14 January 2027 and Claude Opus 4.5 leaves the Claude API on 22 January 2027 (read on 28 December 2026).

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

What changed in the CISA list of exploited vulnerabilities between two days:

```sh
npx -y changedon compare_source_days source=us-cisa-vulnerabilites-exploitees from=2026-12-18 to=2026-12-19
```

## In your repository

This GitHub action keeps the public facts written in your repository true.

A public fact is anything your code copied from a publisher who can change it: a rate, an amount, a date, a list, the name of an AI model or its price. It also knows the versions of runtimes, systems, databases and frameworks. When the publisher changes one, or gives the day it will, the action tells you the file and line, the old, the new, the day, the publisher and a proof page.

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

The issues are on from the first run. The [pull requests](#mark-a-fact) and the [automatic merge](#let-it-merge-by-itself) are off until you turn them on.

- **A name needs nothing.** `gpt-4o`, `node:22` or `postgres:13` is known on sight. Someone has to choose what replaces it, so it comes as an issue.
- **A number needs a mark**, because it does not say what it is: `const SMIC = 12.31; // changedon: fr-smic-hourly-gross`. The correction is certain, so it comes as a pull request once you [turn them on](#mark-a-fact), and in the job summary until then.
- **Nothing to tell, nothing opened.** What is not certain is left as it is, and the job summary says why.

[What it reads, how to mark, and its limits](#github-action)

## Use cases

No recipe needs a key or an account. The notebook one starts with `pip install changedon`, the agent one with `pip install langchain-changedon langchain`; there, `model` is the chat model you already use.

Each one also has a template repository, to copy with **Use this template**.

### A model you call is about to be retired

The retirement dates of OpenAI, Claude and Gemini models, soonest first:

```sh
npx -y changedon list_scheduled_changes topic=ai-models
```

To have an issue in your repository 180 days before a model it calls is retired: the workflow [above](#in-your-repository).

Template: [model-retirement-alert](https://github.com/changedon/model-retirement-alert), the same workflow in a repository to copy.

### A vulnerability enters the CISA list of exploited ones

The [action](#follow-a-whole-register) with `source: us-cisa-vulnerabilites-exploitees`. To ask about one CVE:

```sh
npx -y changedon check_value_presence source=us-cisa-vulnerabilites-exploitees value=CVE-2021-44228
```

Template: [exploited-cve-alert](https://github.com/changedon/exploited-cve-alert), an issue when the catalog changes.

### Your runtime reaches its end of support

86 products, among them Node.js, Python, the AWS Lambda runtimes and the Linux distributions:

```sh
npx -y changedon list_scheduled_changes source=fin-support-nodejs
npx -y changedon list_scheduled_changes topic=software-end-of-life query=python
```

Template: [runtime-end-of-life-alert](https://github.com/changedon/runtime-end-of-life-alert), an issue 180 days before the version in `.nvmrc` or `.python-version` reaches its end of life.

### An official value is written in your code

A minimum wage, a policy rate or an index copied into a constant goes stale without a sign. [Mark it](#mark-a-fact), and the action shows the correction in the job summary, or in a pull request once you turn them on. To fail the build instead, this step fails the build the day the value in force is no longer yours (here the French gross hourly minimum wage):

```yaml
- name: The minimum wage in the code is still the one in force
  run: |
    curl -s "https://changedon.com/api/v1/check_reference_value?reference=fr-smic-hourly-gross&value=12.51" \
      | jq -e '.result.believed.matches'
```

Template: [stale-constant-check](https://github.com/changedon/stale-constant-check), a build that fails when a value of `official-values.json` is no longer in force.

### A firm says it is licensed

Every licence register and warning list of a sector, in one call: listed, ended, warned about, possible match, removed or absent, per register.

```sh
curl "https://changedon.com/api/v1/check_entity_status?value=Coinbase&topic=crypto-licences"
```

Topics: `crypto-licences`, `banks`, `financial-firms`, `investment-funds`, `insurers`, `trust-services`.

Template: [licensed-firm-check](https://github.com/changedon/licensed-firm-check), a daily run that fails when a firm of `firms.json` leaves its register.

### An open data set changes its columns

The columns a data set has today:

```sh
curl -s "https://changedon.com/api/v1/get_source?source=amf-psan" | jq .result.columns
```

Template: [dataset-columns-check](https://github.com/changedon/dataset-columns-check), an issue that names the columns added and removed.

### An agent answers with a value it learned months ago

Give it the tools: the [MCP server](#mcp-server) below, or in Python

```python
from langchain_changedon import get_tools
from langchain.agents import create_agent

agent = create_agent(model, get_tools(["check_reference_value", "list_scheduled_changes", "check_entity_status"]))
agent.invoke({"messages": [("user", "Is GPT-4o still served by the OpenAI API next month?")]})
```

Template: [agent-with-current-facts](https://github.com/changedon/agent-with-current-facts), a LangChain agent that runs with a local model.

### A register changed and you want the rows

In a notebook, one line per row added, modified or removed:

```python
import changedon
changedon.changes("amf-psan", "2026-12-08", "2026-12-22")
```

Template: [register-changes-notebook](https://github.com/changedon/register-changes-notebook), a Jupyter notebook to run or open in Colab.

## What is kept

Registers and data sets of financial regulators (SEC, FDIC, ESMA, EBA, AMF), medicine and food agencies (FDA, EMA, Health Canada, ANSM), the US Federal Register, CISA and NVD, statistics offices (Eurostat, World Bank, Statistics Canada, CSO Ireland), and national open data portals. The full list: [changedon.com/sources](https://changedon.com/sources/).

This repository holds the MCP server and client published on npm as [`changedon`](https://www.npmjs.com/package/changedon) (folder [`client`](client), server code in [`client/src/server.mjs`](client/src/server.mjs)), the API description, examples, and one file per day listing which registers changed.

No key, no account. Limit: 1000 calls per hour per IP address, 30 per 10 seconds per /24 and 4 at a time; 20000 per hour, 300 per 10 seconds and 16 at a time for an address in the IP ranges published by an AI provider (OpenAI, Anthropic, Perplexity, Google, Microsoft (Bingbot), Mistral).

## MCP server

Streamable HTTP endpoint: `https://changedon.com/mcp`

Claude Code:

```sh
claude mcp add --transport http changedon https://changedon.com/mcp
```

Cursor, VS Code, Windsurf (`mcp.json`):

```json
{
  "mcpServers": {
    "changedon": { "url": "https://changedon.com/mcp" }
  }
}
```

A client that only speaks stdio runs the server of this repository, from npm:

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

From a checkout: `node client/bin/changedon.mjs mcp`, or `docker build -t changedon . && docker run -i --rm changedon`. Node 18 or later, no dependency. It answers `initialize` and `tools/list` itself and runs each tool on the REST API below.

Registry name: `com.changedon/changedon` ([server.json](server.json)).

Listed on Glama: [glama.ai/mcp/servers/changedon/changedon](https://glama.ai/mcp/servers/changedon/changedon).

## Tools

| Tool | Returns |
| --- | --- |
| `list_sources` | The source identifiers, with name, publisher, jurisdiction, first and last day kept, and whether the source is read row by row; `limit` and `offset` page the list |
| `get_source` | The full record of one source: publisher, origin URL, licence as shown on its page, kind, first and last day kept, versions, every run of kept days and every change day (newest 100 of each), change days and the last one, whether it is read row by row, its columns when known |
| `list_topics` | The topic codes and the jurisdictions, with the registers online in each; `country` keeps the topics with a register there |
| `search_changes` | With `query` (words) or `scheme` and `id` (a LEI, a SEC CIK, a SIREN, a CVE, a CIS, an EMA product number, an NDC): the changed rows that carry them, newest first, with the exact total and the count per source. Without them: the registers that changed on a `date` (or in an ISO week with `topic`), in a `topic`, a `country`, or the last change days of one `source`. `from`, `to`, `kind`, `limit` (50 at most) and `offset` narrow and page either |
| `get_source_version` | The metadata of the version kept on a day: its SHA-256, its proof page, and `bytes_url` when a public copy of its bytes exists |
| `compare_source_days` | Rows added, modified and removed between two days; 20 rows by default, `limit` up to 100. Counts are complete and add up each day's changes, not the net gap between the two files: a row modified three times counts three times |
| `check_value_presence` | Whether a value is in the version kept on a day: a whole cell, or inside a cell with `match=contains`; `sources` (up to 20, comma-separated) gives one answer per source |
| `get_source_rows` | The rows of the version kept on a day, filtered by a word, or by one column with `column` and `value` (`match=contains` for a part of it); 20 rows by default, `limit` up to 100, `offset` with the `next_offset` given pages the rest |
| `check_entity_status` | Whether a firm is in the licence registers of a sector and on the warning lists kept: listed, warned about, a possible match, removed or absent, per register, with the level of proof of each match |
| `check_reference_value` | A reference value (minimum wage, policy rate, index) on a day, and whether the value you hold still matches |
| `list_scheduled_changes` | What registers date ahead: published rules that take effect later, ends of software support, AI model retirements, public holidays, soonest first. When the publisher gives a month or a quarter and no day, `date` is that period (`2027-Q1`) and `precision` says so |
| `list_fact_changes` | The dated facts of a register whose licence lets only facts out; without `source`, the list of these registers |
| `get_publication_lag` | The days between a date written in a row and the day the row appeared |
| `list_document_changes` | The public documents whose text changed between two kept versions, and the passages added, removed and modified, before and after |
| `get_change_feed` | The Atom feed URL that follows words (`query`), an identifier (`scheme` and `id`), a topic or a source over time, its page, how often it updates, and the email alert pages where a person subscribes. Writes nothing |
| `request_source` | Asks changedon.com to keep a register it does not have: `name`, and `url` (https) and `need` (the question it would answer) when known. Returns an id; the request is kept privately, nothing is published or sent. A text that names a person is refused. The only tool that writes |

## REST API

The same tools over HTTP GET, described in [openapi.json](openapi.json) (live copy: `https://changedon.com/openapi.json`).

```sh
curl "https://changedon.com/api/v1/list_sources?query=esma"
curl "https://changedon.com/api/v1/compare_source_days?source=amf-psan&from=2026-12-01&to=2026-12-09"
curl "https://changedon.com/api/v1/check_value_presence?source=us-cisa-vulnerabilites-exploitees&value=CVE-2021-44228&date=2026-12-09"
```

More in [examples/](examples/): shell, Node.js, Python without dependency.

## Python

```sh
pip install changedon
```

```python
import changedon
changedon.changes("amf-psan", "2026-12-08", "2026-12-22")   # one line per row added, modified or removed
```

Client in [python/changedon](python/changedon), tools for LangChain in [python/langchain-changedon](python/langchain-changedon) and for LlamaIndex in [python/llama-index-tools-changedon](python/llama-index-tools-changedon).

## GitHub action

On the GitHub Marketplace: [ChangedOn public facts](https://github.com/marketplace/actions/changedon-public-facts). The workflow is [above](#in-your-repository).

### Facts known by their name

| In your repository | Read from |
| --- | --- |
| OpenAI and Claude model identifiers in code and configuration | [OpenAI](https://changedon.com/ia-retraits-modeles-openai/), [Claude](https://changedon.com/ia-retraits-modeles-claude/) |
| Gemini, Veo and embedding identifiers in files that call Vertex AI | [Google Cloud](https://changedon.com/ia-google-cloud-retraits/) |
| Node.js: `engines`, `.nvmrc`, `.node-version`, `node-version` in workflows | [Node.js](https://changedon.com/fin-support-nodejs/) |
| Python: `.python-version`, `python-version` in workflows | [Python](https://changedon.com/fin-support-python/) |
| `FROM` in Dockerfiles: node, python, golang, ruby, dotnet | [end of life dates](https://changedon.com/topics/software-end-of-life/) |
| Alpine, Debian and Ubuntu, by the image or the end of its tag (`python:3.11-slim-bullseye` is Debian 11) | the same |
| PostgreSQL, MySQL, MariaDB, Redis and MongoDB images in Dockerfiles, compose files and workflows | the same |
| Django, Rails, Angular, Laravel, Spring Boot and .NET in their manifests | the same |
| AWS Lambda runtimes, by the day AWS deprecates them | [AWS Lambda](https://changedon.com/fin-support-aws-lambda/) |
| Prices of the OpenAI, Claude and Gemini models called | [models.dev](https://changedon.com/ia-modeles-models-dev/), when [LiteLLM](https://changedon.com/ia-prix-modeles-litellm/) gives the same new price |

For an end, the issue opens 180 days before. When the publisher gives a month or a quarter and no day, the issue says that period, and the days count to its last day. For a price, it opens when the model costs more since one of the last 30 days; a price that falls, or that rises on one side and falls on the other, is not told. There is one issue per fact, whatever the number of files, and never a second one. When the publisher moves the day, the open issue is corrected and a comment gives both days.

### Mark a fact

The mark goes in a comment, on the line of the value or alone on the line before:

| File | Mark |
| --- | --- |
| JavaScript, TypeScript | `// changedon: ecb-deposit-facility-rate` or `/* ... */` |
| Python, YAML | `# changedon: gb-minimum-wage` |
| HTML, Markdown | `<!-- changedon: fr-aah-maximum -->` |
| JSON | a file `rates.changedon.json` next to `rates.json`: `{ "/ecb/deposit": "ecb-deposit-facility-rate" }`, each key a [JSON pointer](https://www.rfc-editor.org/rfc/rfc6901) |

| Reference | What is written |
| --- | --- |
| `gb-minimum-wage` | the value in force; `npx -y changedon check_reference_value reference="minimum wage"` finds the code |
| `gb-minimum-wage:since` | the day it runs from |
| `eu-jo-entrees-en-vigueur/32026R2694` | the day a published EU act enters into force, by its CELEX number: a row of [list_scheduled_changes](https://changedon.com/api/v1/list_scheduled_changes?source=eu-jo-entrees-en-vigueur), as `source/id` |

A value announced for a later day comes as a draft pull request that names the day. The draft is ready for review from that day on. When the publisher moves the day, the pull request follows, unless you added a commit to it: you can work on its branch.

The number keeps its form: `1 033,32 €` becomes `1 041,59 €`, and `1_033.32` becomes `1_041.59`. Nothing is written, and the job summary says why, when:

- the reference is unknown, or its value could not be read at the publisher
- the date comes from a list that repeats what publishers say, such as endoflife.date
- the line holds several numbers or several dates
- the value is rounded, in another unit, or more than twice or less than half the one in force (cents, a rate written 0.025)
- the number is not the whole value: an argument, a factor, an index, a version, part of an address
- the line names another currency or a scale, such as thousands
- the file holds a whole number and does not show how it writes decimals
- the mark is in a workflow file, which the token of a workflow cannot change

Pull requests are off by default: the job summary shows each correction. To have them opened, give the job these permissions, set `pull-request: true`, and tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General, of the organization too when there is one:

```yaml
permissions:
  contents: write
  issues: write
  pull-requests: write
```

The run must be on the last commit of the default branch.

GitHub holds your workflows on a pull request opened with the default token until someone approves them. To have your checks run on it, give `token` a token of your own.

It never writes on your default branch by itself: only a pull request does, yours to merge unless you turn on [automerge](#let-it-merge-by-itself). It touches nothing without a mark. A pull request or an issue you close is not opened again for the same change.

In the version after 1.0.3: right before it writes, the action asks for the value again, and writes one only when `state` in the answer is `confirmed` (two official sources) or `single_source` (one official source, read twice). A value still waiting for its second read is told in the job summary, not written.

Template repository, with a pull request and a draft it opened: [marked-value-update](https://github.com/changedon/marked-value-update).

### Let it merge by itself

Off by default. With `automerge: true`, the pull request of a marked value or list merges by itself when the four hold:

1. The source is read at the publisher itself, not at a site that repeats it.
2. The checks of the pull request are green. A repository without a check never merges by itself.
3. The same value was read at the publisher two days in a row (`automerge-days`).
4. The gap with the old value is 20 % at most (`automerge-max-gap`), and a list loses at most a quarter of its lines.

Otherwise it stays a pull request to read, and its text names the first one that is missing. An issue never merges, nor does a day written alone, nor a change that already merged once and was undone. The pull request, and the merge commit unless your repository only rebases, keep the old value, the new one, the days it was read and the proof page.

```yaml
permissions:
  contents: write
  issues: write
  pull-requests: write
  checks: read
  statuses: read
steps:
  - uses: actions/checkout@v4
  - uses: changedon/changedon@v1.0.3
    with:
      pull-request: true
      automerge: true
```

With the default token, as here, GitHub holds your checks until someone approves them, so nothing merges alone. Two ways out: give `token` a token of your own, or start the checks from the same job ([how](#start-the-checks)).

Run it every day, for example with `cron: "40 9 * * *"`: when the publisher is read daily, a day without a reading starts the count again. For a source read every week, the days between two readings count. The merge is made by a later run, an hour at least after the last commit of the pull request. Your checks must fail when the page built from the value is wrong, because nobody reads the pull request before it merges. Put them on the default branch first: a pull request opened before them does not have them until its branch is updated.

[Renovate](https://docs.renovatebot.com/key-concepts/automerge/) refuses to merge without passing checks and by default hands the merge to GitHub. [Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/automating-dependabot-with-github-actions) needs a workflow that calls `gh pr merge --auto`. Both rely on the [auto-merge of GitHub](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request), which has to be allowed in the settings, asks for a paid plan on a private repository, and waits only for the checks your branch protection requires. This action merges by itself instead, once every check has ended and none is red, so it needs neither the setting nor the protection; a protection you have still applies.

#### Start the checks

GitHub [holds the workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) of a pull request opened with the default token until someone approves them, and starts none after a merge made with it. Give `token` a token of your own, or start your checks from the same job with `gh workflow run <file> --ref <branch>`, which needs `actions: write` for the job and `workflow_dispatch` in the file of the checks. The branch is `changedon/<reference>/<new value>`, such as `changedon/fr-aah-maximum/1041.59`.

### Mark a list

A list takes the same mark, and a second one where it ends:

```
# changedon: ai-robots
User-agent: CCBot
User-agent: GPTBot
# changedon: end
```

The pull request adds the missing items and takes out those that are gone, written as the lines already there. It names them.

| Name | List |
| --- | --- |
| `ai-robots` | [AI crawlers and agents](https://changedon.com/ia-robots-liste/), over 200 names |
| `googlebot-ip-ranges` | [Googlebot IP ranges](https://changedon.com/google-googlebot-plages-ip/), IPv4 or IPv6 alone when your list holds one of them |
| `top-level-domains` | [Top-level domains](https://changedon.com/iana-domaines-premier-niveau/) |
| `public-holidays-fr/2027` | [Public holidays in metropolitan France](https://changedon.com/fr-jours-feries/), for the year given |
| `public-holidays-england-and-wales/2027` | [Bank holidays in England and Wales](https://changedon.com/uk-jours-feries/), for the year given |
| `eu-standard-vat-rates` | [Standard VAT rates of the EU](https://changedon.com/ue-taux-tva-27-pays/), one country code and one rate per line: only a rate is corrected |

A list is not read in a Markdown file. A list is left as it is, and the job summary says why, when it is not one item per line all written the same way, when it has a single item, when items without quotes are followed by a word, or when more than half of its items are not in the list of the publisher.

The IP ranges of OpenAI, Anthropic and Perplexity are not offered: their terms do not let ChangedOn hand them out.

### What is left as it is

The job summary lists the retired models it saw and did not tell, with the reason:

- the date holds for another platform: Azure, Bedrock, OpenRouter, or the Gemini API when only Google Cloud gives a date
- the date holds for one version of the model and the code names another
- the publisher gives an earliest day ("not sooner than") and has announced no retirement
- the identifier is in a price table, a menu, a type, a comparison, a token counter, a trace or an example
- in code, the line does not say that it is a model called

Tests, documentation, lock files and files over 1 MB are not searched for names; a marked value in a Markdown file is read. An open range such as `>=20` and a matrix of versions are not told. A version that covers several releases, such as `mongo:6`, is told once all of them have ended. Mistral models are not covered: no list kept here dates them.

Measured on 28 December 2026 on three public repositories the rules had not been tuned on (FastGPT, LibreChat and postiz-app): 11 facts told, 10 right, 1 wrong. The four rounds before, on other repositories, gave 7 of 16, 9 of 9, 12 of 14 and 6 of 6, and most of the causes found were corrected. No price of these three publishers has changed since ChangedOn started keeping them, on 19 December 2026: the price issue was tried on made-up rises only.

### What leaves the runner

The files are read on the runner. These requests go out, and no other:

- To `https://changedon.com/api/v1/`: the names of public lists, the references you wrote in your marks, and the version of the action. One list is read per product found, so a request for `fin-support-django` tells that some repository names Django. Never a file, a path, a line, a value you hold, a secret, or the name of the repository. As with any request, the server sees the IP address of the runner.
- To the API of GitHub, with the token of the job, to list and open the issues and the pull requests. The token goes nowhere else and is not written in the log.

The job log and the job summary hold the findings: path, line, old and new value. In a public repository they are public, as the repository is.

### When something goes wrong

- changedon.com does not answer, or refuses: a warning, and the job stays green. What was read is still told, and the summary never says that all is well. `fail-on-error: true` fails the job instead.
- An input that cannot be read, no checkout, or a permission missing to open what you asked for: the job fails and says what to change.
- Each request to changedon.com is given up after 30 seconds.

### Permissions

| What you use | Permissions of the job |
| --- | --- |
| The job summary alone: `dry-run: true` or `issue: false` | `contents: read` |
| Issues, the default | `contents: read`, `issues: write` |
| Pull requests too | `contents: write`, `issues: write`, `pull-requests: write` |

An issue is recognised by the label `changedon` and a hidden mark in its text, a pull request by its branch: keep them, and the same fact is never opened twice. Two runs at the same moment could each open one, so give the workflow a [concurrency group](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), as in the example at the top.

### Versions

Releases follow [semantic versioning](https://semver.org). An input, an output or a default that changes in a way that breaks a workflow comes with a new major version. A release published after 28 December 2026 is [immutable](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases): its tag cannot move. GitHub advises to pin an action to a full commit SHA; Dependabot and Renovate raise a pinned SHA. The tag `v1` is the first release and does not follow the later ones.

The action installs nothing and calls no other action: it is the JavaScript of [action/](action/) and [client/](client/), run by the Node.js of the runner, version 18.11 or later.

### Anywhere else

The same reading runs from a command, with no GitHub in it:

```sh
npx --yes changedon check
```

`--format sarif`, `json`, `markdown` or `gitlab-codequality`, and `--fail-on-finding` to stop the build. All the options: [client/README.md](client/README.md#check-a-repository). It needs Node.js 18.11 or later, git, and the files checked out.

- **Jenkins**, a stage of a declarative pipeline, run on Jenkins 2.580.3:

  ```groovy
  stage('Public facts') {
    steps {
      sh 'npx --yes changedon check'
    }
  }
  ```

- **GitLab**: a [CI/CD component](https://gitlab.com/changedon/public-facts) with issues and merge requests, on trial, no version released yet.

### Other tools

- AI models alone: [model-eol](https://github.com/thossullivan/model-eol) opens issues and pull requests, and [Sunset](https://github.com/AppliedBenchmark/sunset) covers more platforms, Azure, Bedrock and Mistral among them.
- Versions of packages and images: [Renovate](https://docs.renovatebot.com/) and [Dependabot](https://docs.github.com/en/code-security/dependabot) raise them.
- Values: Renovate can read changedon.com through a [custom datasource](https://docs.renovatebot.com/modules/datasource/custom/) and a [regex manager](https://docs.renovatebot.com/modules/manager/regex/) that you write, and so can [updatecli](https://www.updatecli.io/). Renovate compares versions: tried with 45.57.0 on 28 December 2026, it proposed a rate that rose, stayed silent on one that fell, and wrote `12.51` in place of `12,31`.

### Inputs

None is required.

| Input | Default | |
| --- | --- | --- |
| `within` | `180` | Days before the end of a fact known by its name, 0 to 730. |
| `ignore` | | Paths not to read, separated by commas or new lines: a folder, a file, or a pattern with `*` and `**`. |
| `issue` | `true` | `false` writes the job summary only: no issue, no pull request. |
| `pull-request` | `false` | `true` opens a pull request for each marked fact that changed. |
| `dry-run` | `false` | `true` shows the findings in the job summary and opens, closes or changes nothing. |
| `automerge` | `false` | `true` lets these pull requests [merge by themselves](#let-it-merge-by-itself) when four conditions hold. |
| `automerge-days` | `2` | Days in a row the same value must be read at the publisher, 1 to 30. |
| `automerge-max-gap` | `20` | Widest gap with the old value, in percent, 0 to 100. |
| `fail-on-change` | `false` | Fails the job when there is something to tell. |
| `fail-on-error` | `false` | Fails the job when changedon.com could not be read. |
| `token` | the token of the job | Opens the issues and the pull requests. |
| `source` | | Registers to follow instead of the facts of your repository, 10 at most. See [Follow a whole register](#follow-a-whole-register). |
| `days` | `1` | With `source`: how many days back to look, 1 to 30. |

Outputs: `changed` (`true` or `false`) and `changes`, a JSON list with one form for every fact: `fact`, `name`, `publisher`, `old`, `new`, `from`, `page`, `proof`, `gesture` (`issue` or `pull request`) and `places` (`path`, `line`).

### Follow a whole register

With `source`, the action follows registers instead of your repository, and opens an issue when one changes. Run it every day, or give `days` the interval of your schedule:

```yaml
- uses: changedon/changedon@v1.0.3
  with:
    source: amf-psan
```

## Files for machines

| Address | Content |
| --- | --- |
| `https://changedon.com/sources.json` | Every source: identifier, name, publisher, jurisdiction, first and last day kept |
| `https://changedon.com/<source>/index.json` | The days a source changed, with counts and SHA-256 |
| `https://changedon.com/<source>/<day>.json` | The rows added, modified and removed that day |
| `https://changedon.com/removals.json` | Rows seen absent 7 days in a row, all registers |
| `https://changedon.com/corrections.json` | Rows whose date changed after publication |
| `https://changedon.com/benchmark.json` | Monthly dated questions with their answers, computed from the changes |
| `https://changedon.com/anchors.json` | Daily lists of version hashes, timestamped with OpenTimestamps |
| `https://changedon.com/llms.txt` | The same map, for language models |
| `https://huggingface.co/datasets/ChangedOn/changedon` | The daily change files, the list of sources and the benchmark, as a dataset |

## Daily files in this repository

[changes/](changes/) receives one JSON file per day: the registers that changed that day, with the counts of rows added, modified and removed and the page of each change. [sources.json](sources.json) is the list of sources on the day of the last commit.

## Contributing

A register to add, a wrong row, a bug: [open an issue](https://github.com/changedon/changedon/issues/new/choose). How this repository is built: [CONTRIBUTING.md](CONTRIBUTING.md). A security problem: [SECURITY.md](SECURITY.md).

## Citing

Each answer carries a `cite` field with the address of the page that shows the change. Give that address when reporting a fact read here.

## Licence

The client and the examples are under the MIT licence ([LICENSE](LICENSE)). Each source stays under the licence of its publisher, named on the page of the source.
