# MCP server

Streamable HTTP endpoint: `https://changedon.com/mcp`

| Client | One line |
| --- | --- |
| Claude Code | `claude mcp add --transport http changedon https://changedon.com/mcp` |
| Codex | `codex mcp add changedon --url https://changedon.com/mcp` |
| Gemini CLI | `gemini mcp add --scope user --transport http changedon https://changedon.com/mcp` |
| VS Code, GitHub Copilot | `code --add-mcp '{"name":"changedon","type":"http","url":"https://changedon.com/mcp"}'` |

Each has its own file, for a setup shared in the repository:

| Client | File | Content |
| --- | --- | --- |
| Claude Code | `.mcp.json` | `{ "mcpServers": { "changedon": { "type": "http", "url": "https://changedon.com/mcp" } } }` |
| Cursor | `.cursor/mcp.json` | `{ "mcpServers": { "changedon": { "url": "https://changedon.com/mcp" } } }` |
| VS Code, GitHub Copilot | `.vscode/mcp.json` | `{ "servers": { "changedon": { "type": "http", "url": "https://changedon.com/mcp" } } }` |
| GitHub Copilot CLI | `.mcp.json` | as Claude Code |
| Gemini CLI | `.gemini/settings.json` | `{ "mcpServers": { "changedon": { "type": "http", "url": "https://changedon.com/mcp" } } }` |
| Devin Desktop, formerly Windsurf | `.devin/mcp_config.json` | `{ "mcpServers": { "changedon": { "url": "https://changedon.com/mcp", "transport": "http" } } }` |
| Cline | its MCP settings | `{ "mcpServers": { "changedon": { "type": "streamableHttp", "url": "https://changedon.com/mcp" } } }` |

An agent that has a terminal needs no server: [the same tools from the command line](coding-agents.md#without-a-server).

A client that only speaks stdio runs the server of this repository, from npm:

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

From a checkout: `node client/bin/changedon.mjs mcp`, or `docker build -t changedon . && docker run -i --rm changedon`. Node 18 or later, no dependency. It answers `initialize` and `tools/list` itself and runs each tool on the [REST API](api.md).

Registry name: `com.changedon/changedon` ([server.json](../server.json)).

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
