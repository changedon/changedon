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
Limit: 1000 calls per hour per IP address, 30 per 10 seconds per /24 and 4 at a time; 20000 per hour, 300 per 10 seconds and 16 at a time for an address in the IP ranges published by an AI provider (OpenAI, Anthropic, Perplexity, Google, Microsoft (Bingbot), Mistral).
