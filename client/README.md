# changedon

Client, command line and MCP server for [changedon.com](https://changedon.com): the daily change history of public registers and open data sets. Financial regulators, medicine agencies, recall lists, company registers. For each source, a version is kept each time its file changes, with its SHA-256, and the rows added, modified and removed between two days.

No key, no account. Read-only on the data: `request_source` alone keeps something, the name of a register you want. Limit: 1000 calls per hour per IP address, 30 per 10 seconds per /24 and 4 at a time; 20000 per hour, 300 per 10 seconds and 16 at a time for an address in the IP ranges published by an AI provider (OpenAI, Anthropic, Perplexity, Google, Microsoft (Bingbot), Mistral).

Measured on 2026-12-30: one hundred questions on official values and dated changes, answers checked against the files of the publishers. One run per model; every question and answer is on [the benchmark page](https://changedon.com/benchmark/freshness-2026-12/).

| Right answers out of 100 | Web search | Web search and changedon |
| --- | --- | --- |
| `claude-haiku-5-5` | 67 | 96 |
| `claude-sonnet-5-5` | 94 | 99 |

## MCP server

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

`changedon mcp` is a stdio MCP server: it answers `initialize` and `tools/list` itself, from `src/tools.json`, and runs each `tools/call` on the REST API (`https://changedon.com/api/v1/<tool>`). Its code is `src/server.mjs`. `changedon mcp --remote` relays every message as is to the hosted server instead.

A client that speaks Streamable HTTP can use `https://changedon.com/mcp` directly.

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

`list_day_changes`, `list_source_changes`, `list_entity_changes` and `list_topic_changes`, folded into `search_changes` in version 0.1.4, are no longer listed but still answer as before, under their name, on the server, the command line and `call`; so do the names used before version 0.1.2 (`changes_on`, `state_on`, `changes_between`, `latest_changes`, `present_on`, `rows_on`, `entity_changes`, `topic_changes`, `publication_lag`, `document_changes`).

## Command line

```sh
npx changedon list_sources query=esma limit=50 offset=0
npx changedon get_source source=amf-psan
npx changedon search_changes query=binance from=2026-12-01
npx changedon search_changes scheme=cve id=CVE-2024-3400
npx changedon search_changes date=2026-12-08 country=FR
npx changedon list_topics country=FR
npx changedon compare_source_days source=amf-psan from="7 days ago" to=today limit=50
npx changedon check_value_presence source=amf-psan value="STACKINSAT SAS" date=2026-12-09
npx changedon check_value_presence source=amf-psan value=coinbase date=today match=contains
npx changedon check_value_presence sources=amf-psan,esma-mica-casps value=coinbase date=today match=contains
npx changedon get_source_rows source=us-fdic-faillites-bancaires limit=20
npx changedon get_source_rows source=us-openfda-rappels-medicaments column=classification value="Class I"
npx changedon get_change_feed scheme=cve id=CVE-2024-3400
npx changedon get_source_version amf-psan 2026-12-09
npx changedon check_value_presence --source amf-psan --value coinbase
```

Arguments are `key=value`, `--key value`, or plain values in the order of the tool (`get_source_version source date`, `check_value_presence source value date`, `compare_source_days source from to`). Without `date`, `get_source_version`, `get_source_rows` and `check_value_presence` read the version kept today.

Too many calls at once wait their turn and are sent again (from version 0.1.20). The hourly and daily limits are returned as an error that says when calls are accepted again.

## Check a repository

```sh
npx changedon check
```

Reads the tracked files of the git repository you are in and tells which public facts written in them changed, or will: an AI model or a version near its end, a value or a list marked `changedon: <reference>` that its publisher changed. Each finding gives the file and line, the old, the new, the day, the publisher and its page.

| Option | Effect |
| --- | --- |
| `--format` | `text` (default), `json`, `sarif`, `gitlab-codequality` or `markdown` |
| `--output <file>` | Writes there instead of the standard output |
| `--within <days>` | How many days ahead to look for an end, 0 to 730, 180 by default |
| `--ignore <path>` | A folder, a file or a pattern with `*` and `**` not to read; may be repeated |
| `--fail-on-finding` | Exits with code 1 when there is something to tell |
| `--fail-on-error` | Exits with code 1 when changedon.com could not be read |

Without the last two options the exit code is 0, also when changedon.com does not answer: a warning goes to the standard error. A wrong option, or a folder that is not a git repository, gives 2.

`--format json` prints one object, the same from one version to the next as long as `format` is 1: `findings` (each with `fact`, `name`, `publisher`, `ends`, `old`, `new`, `from`, `announced`, `days`, `page`, `proof`, `gesture`, `places`, `title`, `body`), `aside` (left as it is, with the `reason`), `right` (marked values up to date), `filesRead`, `within` and `errors` (what could not be read: when it is not empty, no finding does not mean that all is right). A key may be added. [For coding agents](https://github.com/changedon/changedon/blob/main/docs/coding-agents.md).

Files are read one at a time. Left out, and counted on the error output with the reason: files over 1 MB, binary files, and JSON files in a folder that holds more than 500 of them, unless one carries a `changedon:` mark. `--format json` gives the counts under `skipped` (from version 0.1.21).

| Exit code | Of `check` | Of a tool |
| --- | --- | --- |
| 0 | It ran | The answer is on the standard output |
| 1 | `--fail-on-finding` or `--fail-on-error` asked for it | No answer: the reason is on the standard error |
| 2 | Wrong option, or no git repository | Unknown command |

A tracked file over 1 MB is not read.

Nothing is written in the repository and no code hosting platform is called. What leaves your machine is a list of requests to `https://changedon.com/api/v1/`: the names of public lists, among them one per product found (`fin-support-django` when a manifest names Django), and the references you wrote in your marks. Never a file, a path, a line, the value you hold or the name of the repository. As with any request, the server sees your IP address.

How to mark a value: https://github.com/changedon/changedon/blob/main/docs/action.md#mark-a-fact

From version 0.1.23, a number inside a sentence is marked on its element, in HTML, Markdown, Svelte, Astro and Vue files:

```html
<p>From 15 000 to <span data-changedon="fr-micro-bnc-ceiling">83 600</span> euros of yearly receipts.</p>
```

The mark goes around one number. A text that comes from the code, such as `{RATE}`, is marked where the code writes it.

In a GitLab CI/CD job, `changedon gitlab` does the same reading, writes a Code Quality report with `--report <file>`, and opens issues (`--issues`) and merge requests (`--merge-requests`) with the token in `CHANGEDON_GITLAB_TOKEN`: `npx changedon gitlab --help`.

## Library

```js
import { compareSourceDays, getSourceRows, listChangedRegisters, searchChanges } from 'changedon';

const found = await searchChanges('binance', { kind: 'added' });
console.log(found.result.by_source, found.result.rows[0]?.url);

const day = await listChangedRegisters({ date: '2026-12-08', country: 'FR' });
console.log(day.result.total, day.result.registers[0]);

const { result } = await compareSourceDays('amf-psan', '2026-12-01', '2026-12-09');
console.log(result.counts, result.cite);

const held = await getSourceRows('amf-psan', { query: 'coinbase' });
console.log(held.result.rows_matching, held.result.rows);
```

Every answer carries the SHA-256 of the versions it read and the address of a proof page, so a change can be cited with its date and checked later.

## Links

- Sources: https://changedon.com/sources/
- OpenAPI: https://changedon.com/openapi.json
- For language models: https://changedon.com/llms.txt
