# REST API, Python and data files

The [tools of the MCP server](mcp.md#tools) over HTTP GET, described in [openapi.json](../openapi.json) (live copy: `https://changedon.com/openapi.json`).

```sh
curl "https://changedon.com/api/v1/list_sources?query=esma"
curl "https://changedon.com/api/v1/compare_source_days?source=amf-psan&from=2026-12-01&to=2026-12-09"
curl "https://changedon.com/api/v1/check_value_presence?source=us-cisa-vulnerabilites-exploitees&value=CVE-2021-44228&date=2026-12-09"
```

More in [examples/](../examples/): shell, Node.js, Python without dependency.

## Limits

No key, no account. Limit: 1000 calls per hour per IP address, 30 per 10 seconds per /24 and 4 at a time; 20000 per hour, 300 per 10 seconds and 16 at a time for an address in the IP ranges published by an AI provider (OpenAI, Anthropic, Perplexity, Google, Microsoft (Bingbot), Mistral).

## Python

```sh
pip install changedon
```

```python
import changedon
changedon.changes("amf-psan", "2026-12-08", "2026-12-22")   # one line per row added, modified or removed
```

Client in [python/changedon](../python/changedon), tools for LangChain in [python/langchain-changedon](../python/langchain-changedon) and for LlamaIndex in [python/llama-index-tools-changedon](../python/llama-index-tools-changedon).

## What is kept

Registers and data sets of financial regulators (SEC, FDIC, ESMA, EBA, AMF), medicine and food agencies (FDA, EMA, Health Canada, ANSM), the US Federal Register, CISA and NVD, statistics offices (Eurostat, World Bank, Statistics Canada, CSO Ireland), and national open data portals. The full list: [changedon.com/sources](https://changedon.com/sources/).

When a list was read only once, the answer says so: no change observed yet.

This repository holds the MCP server and client published on npm as [`changedon`](https://www.npmjs.com/package/changedon) (folder [`client`](../client), server code in [`client/src/server.mjs`](../client/src/server.mjs)), the API description, examples, and one file per day listing which registers changed.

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

[changes/](../changes/) receives one JSON file per day: the registers that changed that day, with the counts of rows added, modified and removed and the page of each change. [sources.json](../sources.json) is the list of sources on the day of the last commit.
