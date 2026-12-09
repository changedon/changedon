#!/bin/sh
# The MCP endpoint by hand: list the tools, then call one.
MCP=https://changedon.com/mcp
H1='content-type: application/json'
H2='accept: application/json, text/event-stream'
H3='mcp-protocol-version: 2025-06-18'
curl -s "$MCP" -H "$H1" -H "$H2" -H "$H3" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
curl -s "$MCP" -H "$H1" -H "$H2" -H "$H3" -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"latest_changes","arguments":{"source":"amf-psan","days":5}}}'
