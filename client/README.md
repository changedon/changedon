# changedon

Client, command line and MCP server for [changedon.com](https://changedon.com): the daily change history of public registers and open data sets. Financial regulators, medicine agencies, recall lists, company registers. For each source, one version is kept per day, with its SHA-256, and the rows added, modified and removed between two days.

No key, no account. Limit: 120 calls per hour per IP address.

## MCP server

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

A client that speaks Streamable HTTP can use `https://changedon.com/mcp` directly.

| Tool | Returns |
| --- | --- |
| `list_sources` | The source identifiers, with name, publisher and jurisdiction |
| `search_changes` | The changed rows of every register that carry the words, newest first, with the count per source |
| `changes_on` | Every register that changed on one day, with its counts, the most changed first |
| `state_on` | The version kept on a day, with its SHA-256 |
| `changes_between` | Rows added, modified and removed between two days |
| `latest_changes` | The last days a source changed, with counts and SHA-256 |
| `present_on` | Whether an exact value is in the version kept on a day |
| `entity_changes` | The changed rows that carry a LEI, a SEC CIK or a SIREN, in every register |
| `topic_changes` | The latest changes of all the registers of one topic, several countries together |
| `publication_lag` | The days between a date written in a row and the day the row appeared |

## Command line

```sh
npx changedon list_sources query=esma
npx changedon search_changes query=binance from=2026-12-01
npx changedon changes_on date=2026-12-08
npx changedon changes_between source=amf-psan from=2026-12-01 to=2026-12-09
npx changedon present_on source=amf-psan value="STACKINSAT SAS" date=2026-12-09
```

## Library

```js
import { changesBetween, changesOn, searchChanges } from 'changedon';

const found = await searchChanges('binance', { kind: 'added' });
console.log(found.result.by_source, found.result.rows[0]?.url);

const day = await changesOn('2026-12-08', { country: 'FR' });
console.log(day.result.totals);

const { result } = await changesBetween('amf-psan', '2026-12-01', '2026-12-09');
console.log(result.counts, result.cite);
```

Every answer carries the SHA-256 of the versions it read and the address of a proof page, so a change can be cited with its date and checked later.

## Links

- Sources: https://changedon.com/sources/
- OpenAPI: https://changedon.com/openapi.json
- For language models: https://changedon.com/llms.txt
