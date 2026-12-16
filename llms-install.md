# Installing ChangedOn in an MCP client

ChangedOn is a hosted, read-only MCP server. No key, no account, nothing to build.

## Preferred: Streamable HTTP

Add this to the MCP settings of the client:

```json
{
  "mcpServers": {
    "changedon": { "type": "streamableHttp", "url": "https://changedon.com/mcp" }
  }
}
```

## If the client only speaks stdio

```json
{
  "mcpServers": {
    "changedon": { "command": "npx", "args": ["-y", "changedon", "mcp"] }
  }
}
```

Requires Node.js. No environment variable.

## Check

Call `list_sources` with `query: "esma"`. The answer lists source identifiers.
Limit: 120 calls per hour per IP address, 100 rows per call.
