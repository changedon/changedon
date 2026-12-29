/** MCP server over stdio: answers initialize, ping and tools/list itself, and runs tools/call on the changedon.com REST API. */
import { readFileSync } from "node:fs";
import { VERSION, call } from "./index.mjs";

const CATALOG = JSON.parse(
  readFileSync(new URL("./tools.json", import.meta.url), "utf8"),
);
/** Protocol versions this server speaks, newest first. */
export const PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];
/** Every tool reads public data, except request_source. */
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};
/** request_source keeps a request on changedon.com: it writes, destroys nothing, and stays on changedon.com. */
const KEEPS_A_REQUEST = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
/** The tools listed by tools/list, with their input schema. */
export const TOOL_DEFINITIONS = CATALOG.tools.map((tool) => ({
  ...tool,
  annotations: tool.name === "request_source" ? KEEPS_A_REQUEST : READ_ONLY,
}));
export const INSTRUCTIONS = CATALOG.instructions;

/** What a model gets when it does not ask otherwise, as on changedon.com/mcp: the REST API alone would send every row and file proof. */
const MODEL_DEFAULTS = { check_entity_status: { detail: "short" } };

const result = (id, value) => ({ jsonrpc: "2.0", id, result: value });
const failure = (id, code, message) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

/** Run one tool through the REST API; an error answer becomes an MCP tool error, not a protocol error. */
export async function runTool(params = {}, options) {
  try {
    const answer = await call(
      params.name,
      { ...MODEL_DEFAULTS[params.name], ...params.arguments },
      options,
    );
    return {
      content: [{ type: "text", text: JSON.stringify(answer, null, 2) }],
      structuredContent: answer,
    };
  } catch (error) {
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}

/** Answer one JSON-RPC message; returns the messages to write back (none for a notification). */
export async function handle(message, options) {
  const { id, method, params } = message ?? {};
  if (id === undefined || id === null) return [];
  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      return [
        result(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked)
            ? asked
            : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "changedon", title: "ChangedOn", version: VERSION },
          instructions: INSTRUCTIONS,
        }),
      ];
    }
    case "ping":
      return [result(id, {})];
    case "tools/list":
      return [result(id, { tools: TOOL_DEFINITIONS })];
    case "tools/call":
      return [result(id, await runTool(params, options))];
    default:
      return [failure(id, -32601, `Method not found: ${method}`)];
  }
}
