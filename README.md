# ChangedOn

[changedon.com](https://changedon.com) keeps one version per day of public registers and open data sets, with the SHA-256 of each version, and computes the rows added, modified and removed between two days. Sources: financial regulators (SEC, FDIC, ESMA, EBA, AMF), medicine and food agencies (FDA, EMA, Health Canada, ANSM), the US Federal Register, CISA and NVD, statistics offices (Eurostat, World Bank, Statistics Canada, CSO Ireland), and national open data portals.

This repository holds the client, the API description, examples, and one file per day listing which registers changed.

No key, no account. Limit: 120 calls per hour per IP address.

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

A client that only speaks stdio:

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

Registry name: `com.changedon/changedon` ([server.json](server.json)).

## Tools

| Tool | Returns |
| --- | --- |
| `list_sources` | The source identifiers, with name, publisher and jurisdiction |
| `search_changes` | The changed rows of every register that carry the words, newest first, with the count per source |
| `changes_on` | Every register that changed on one day, with its counts, the most changed first |
| `state_on` | The version kept on a day, with its SHA-256 |
| `changes_between` | Rows added, modified and removed between two days |
| `latest_changes` | The last days a source changed, with counts and SHA-256 |
| `present_on` | Whether an exact value is in the version kept on a day |
| `rows_on` | The rows of the version kept on a day, filtered by a word or by one column, at most 100 |
| `entity_changes` | The changed rows that carry a LEI, a SEC CIK or a SIREN, in every register |
| `topic_changes` | The latest changes of all the registers of one topic, several countries together |
| `publication_lag` | The days between a date written in a row and the day the row appeared |

## REST API

The same tools over HTTP GET, described in [openapi.json](openapi.json) (live copy: `https://changedon.com/openapi.json`).

```sh
curl "https://changedon.com/api/v1/list_sources?query=esma"
curl "https://changedon.com/api/v1/changes_between?source=amf-psan&from=2026-12-01&to=2026-12-09"
curl "https://changedon.com/api/v1/present_on?source=us-cisa-vulnerabilites-exploitees&value=CVE-2021-44228&date=2026-12-09"
```

More in [examples/](examples/): shell, Node.js, Python without dependency.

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

## Citing

Each answer carries a `cite` field with the address of the page that shows the change. Give that address when reporting a fact read here.

## Licence

The client and the examples are under the MIT licence ([LICENSE](LICENSE)). Each source stays under the licence of its publisher, named on the page of the source.
