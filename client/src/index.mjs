/** Client for changedon.com: the daily change history of public registers and open data sets. */

export const BASE = "https://changedon.com";
export const MCP_ENDPOINT = `${BASE}/mcp`;
export const VERSION = "0.1.22";
export const USER_AGENT = `changedon-npm/${VERSION}`;
export const TOOLS = [
  "list_sources",
  "get_source",
  "list_topics",
  "search_changes",
  "compare_source_days",
  "get_source_version",
  "get_source_rows",
  "check_value_presence",
  "check_entity_status",
  "check_reference_value",
  "list_scheduled_changes",
  "list_document_changes",
  "list_fact_changes",
  "get_publication_lag",
  "get_change_feed",
  "request_source",
];
/** Tools folded into search_changes in 0.1.4: still served with their former answer, no longer listed. */
export const FOLDED_TOOLS = [
  "list_day_changes",
  "list_source_changes",
  "list_entity_changes",
  "list_topic_changes",
];
/** Tool names before 0.1.2, still accepted and sent under their current name. */
export const LEGACY_TOOLS = Object.freeze({
  changes_on: "list_day_changes",
  latest_changes: "list_source_changes",
  changes_between: "compare_source_days",
  state_on: "get_source_version",
  rows_on: "get_source_rows",
  present_on: "check_value_presence",
  entity_changes: "list_entity_changes",
  topic_changes: "list_topic_changes",
  document_changes: "list_document_changes",
  publication_lag: "get_publication_lag",
});
/** The current name of a tool, from its current or its legacy name. */
export const toolName = (tool) =>
  Object.hasOwn(LEGACY_TOOLS, tool) ? LEGACY_TOOLS[tool] : tool;

/** The arguments a tool takes without a name on the command line, in order. */
export const POSITIONAL = Object.freeze({
  list_sources: ["query"],
  get_source: ["source"],
  list_topics: ["country"],
  search_changes: ["query"],
  compare_source_days: ["source", "from", "to"],
  get_source_version: ["source", "date"],
  get_source_rows: ["source"],
  check_value_presence: ["source", "value", "date"],
  check_entity_status: ["value", "topic", "country"],
  check_reference_value: ["reference", "value", "date"],
  list_scheduled_changes: ["topic", "from", "to"],
  list_document_changes: ["query"],
  list_fact_changes: ["source", "days"],
  get_publication_lag: ["source"],
  get_change_feed: ["query"],
  request_source: ["name", "url", "need"],
  list_day_changes: ["date"],
  list_source_changes: ["source", "days"],
  list_entity_changes: ["scheme", "id"],
  list_topic_changes: ["topic"],
});

/**
 * What each tool needs before a call leaves the machine, as the server checks it.
 * One entry per need; "a|b+c" means a, or b with c.
 */
export const NEEDS = Object.freeze({
  get_source: ["source"],
  search_changes: ["query|scheme+id|date|topic|source|country"],
  compare_source_days: ["source", "from", "to"],
  get_source_version: ["source"],
  get_source_rows: ["source"],
  check_value_presence: ["value", "source|sources"],
  check_entity_status: ["value"],
  list_scheduled_changes: ["source|topic|country"],
  get_change_feed: ["query|scheme+id|topic|source"],
  request_source: ["name"],
  list_source_changes: ["source"],
  list_entity_changes: ["scheme", "id"],
});

const given = (value) =>
  value !== undefined &&
  value !== null &&
  value !== "" &&
  !(Array.isArray(value) && value.length === 0);

/** The first need of a tool that the arguments leave unmet, written for a person; null when none. */
export function missingArgument(tool, args = {}) {
  for (const need of NEEDS[tool] ?? []) {
    const options = need.split("|").map((option) => option.split("+"));
    if (!options.some((keys) => keys.every((key) => given(args[key]))))
      return options.map((keys) => keys.join(" with ")).join(", or ");
  }
  return null;
}

/** Read command line arguments for a tool: key=value, --key value, --key=value, or plain values in the order POSITIONAL gives; throws on an extra plain value. */
export function parseArgs(name, argv) {
  const tool = toolName(name);
  const order = POSITIONAL[tool] ?? [];
  const args = {};
  let next = 0;
  for (let i = 0; i < argv.length; i += 1) {
    const word = String(argv[i]);
    const named = /^(?:--)?([a-z][a-z0-9_]*)=([\s\S]*)$/.exec(word);
    const flag = /^--([a-z][a-z0-9_]*)$/.exec(word);
    if (named) args[named[1]] = named[2];
    else if (flag) args[flag[1]] = argv[++i] ?? "";
    else if (next < order.length) args[order[next++]] = word;
    else
      throw new Error(
        `unexpected argument "${word}" for ${tool}; give it as key=value${order.length ? ` (plain values: ${order.join(", ")})` : ""}`,
      );
  }
  return args;
}

/** The longest wait the server asks for when calls come too fast; the hourly and daily limits ask for more. */
const SHORT_WAIT_S = 10;
const TRIES_MAX = 6;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Send a request, and send it again after a 429 that asks for a short wait: a few calls at a time are served, the others wait their turn. An hourly or daily limit is returned at once. */
async function sendInTurn(send, url, init, wait) {
  for (let tries = 1; ; tries += 1) {
    const response = await send(url, init);
    if (response.status !== 429 || tries === TRIES_MAX) return response;
    const seconds = Number(response.headers.get("retry-after") || Infinity);
    if (!(seconds <= SHORT_WAIT_S)) return response;
    await response.body?.cancel();
    await wait((seconds + (tries - 1) + Math.random()) * 1000);
  }
}

/** Call one tool of the REST API; returns the parsed answer, throws on an error answer. Calls made too fast wait their turn. */
export async function call(
  name,
  args = {},
  { fetch: send = fetch, base = BASE, wait = pause } = {},
) {
  const tool = toolName(name);
  if (!TOOLS.includes(tool) && !FOLDED_TOOLS.includes(tool))
    throw new Error(`unknown tool ${name}; tools: ${TOOLS.join(", ")}`);
  const missing = missingArgument(tool, args);
  if (missing) throw new Error(`${tool} needs ${missing}; nothing was sent`);
  const query = new URLSearchParams(
    Object.entries(args)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => [k, String(v)]),
  );
  const response = await sendInTurn(
    send,
    `${base}/api/v1/${tool}${query.size ? `?${query}` : ""}`,
    { headers: { accept: "application/json", "user-agent": USER_AGENT } },
    wait,
  );
  const answer = await response.json();
  if (!response.ok || answer.error)
    throw new Error(answer.error ?? `HTTP ${response.status}`);
  return answer;
}

/** The source identifiers, with name, publisher and jurisdiction. */
export const listSources = (query, options) =>
  call("list_sources", { query }, options);
/** The full record of one source: publisher, origin URL, licence, kind, days kept, change days, columns when known. */
export const getSource = (source, options) =>
  call("get_source", { source }, options);
/** The topic and country codes, with their registers; country keeps the topics with a register there. */
export const listTopics = (country, options) =>
  call("list_topics", { country }, options);
/** The changed rows that carry the words, newest first; without query, the registers that changed. Filters: date (or from, to), source, topic, country, kind, limit, offset. */
export const searchChanges = (query, filters = {}, options) =>
  call("search_changes", { ...filters, query }, options);
/** The changed rows that carry one identifier (scheme: lei, cik, siren, cve, cis, ema, ndc, uai, atc, isin); same filters as searchChanges. */
export const searchChangesById = (scheme, id, filters = {}, options) =>
  call("search_changes", { ...filters, scheme, id }, options);
/** The registers that changed: filters date (a day, or an ISO week with topic), topic, country or source, then from, to, kind, limit, offset. */
export const listChangedRegisters = (filters = {}, options) =>
  call("search_changes", filters, options);
/** Every register that changed on one day, with its counts; filters: topic, country. Folded into searchChanges: its former answer. */
export const listDayChanges = (date, filters = {}, options) =>
  call("list_day_changes", { ...filters, date }, options);
/** The version kept on a day, with its SHA-256. */
export const getSourceVersion = (source, date, options) =>
  call("get_source_version", { source, date }, options);
/** Rows added, modified and removed between two days. */
export const compareSourceDays = (source, from, to, options) =>
  call("compare_source_days", { source, from, to }, options);
/** The last days a source changed, with counts and SHA-256. Folded into searchChanges: its former answer. */
export const listSourceChanges = (source, days, options) =>
  call("list_source_changes", { source, days }, options);
/** Whether a value is in the version kept on a day; source is one identifier, or an array of up to 20 for one answer per source; match: 'exact' (a whole cell, the default) or 'contains'. */
export const checkValuePresence = (source, value, date, options = {}) =>
  call(
    "check_value_presence",
    {
      [Array.isArray(source) ? "sources" : "source"]: source,
      value,
      date,
      match: options.match,
    },
    options,
  );
/** The rows of the version kept on a day (today by default); filters: date, query (text inside a cell), column and value (one column holds the value; match: 'contains' for a part of it), limit. */
export const getSourceRows = (source, filters = {}, options) =>
  call("get_source_rows", { ...filters, source }, options);
/** The changed rows that carry a LEI, a SEC CIK, a SIREN, a CVE or a medicine code. Folded into searchChangesById: its former answer. */
export const listEntityChanges = (scheme, id, options) =>
  call("list_entity_changes", { scheme, id }, options);
/** The latest changes of all the registers of one topic. Folded into searchChanges: its former answer. */
export const listTopicChanges = (topic, options) =>
  call("list_topic_changes", { topic }, options);
/** Whether a firm is in the licence registers of every sector, or of one topic (crypto-licences, banks, financial-firms, investment-funds, insurers, trust-services), and on the warning lists kept, each match with its level of proof; filters: country, date, offset, identifiers (lei:..., national:..., vat:..., bic:..., domain:...), home_country. */
export const checkEntityStatus = (value, topic, filters = {}, options) =>
  call("check_entity_status", { ...filters, value, topic }, options);
/** A reference value (a minimum wage, a policy rate, an index) on a day (today by default), and whether the value given still matches; without reference, the list of references. */
export const checkReferenceValue = (reference, value, date, options) =>
  call("check_reference_value", { reference, value, date }, options);
/** What registers date ahead (published rules that take effect later, ends of software support, AI model retirements, public holidays), soonest first; scope: source, topic or country; filters: kind, query, from, to, limit, offset. */
export const listScheduledChanges = (scope, options) =>
  call("list_scheduled_changes", scope, options);
/** The dated facts of a register whose licence lets only facts out; without source, the list of these registers. */
export const listFactChanges = (source, options) =>
  call("list_fact_changes", { source }, options);
/** The days between a date written in a row and the day the row appeared. */
export const getPublicationLag = (source, options) =>
  call("get_publication_lag", { source }, options);
/** The public documents whose text changed, by words or source; with source and id, the passages added, removed and modified. */
export const listDocumentChanges = (args, options) =>
  call("list_document_changes", args, options);
/** The Atom feed URL that follows changes over time, its page and the email alert pages; args: one of { query }, { scheme, id }, { topic }, { source }. Writes nothing. */
export const getChangeFeed = (args, options) =>
  call("get_change_feed", args, options);
/** Ask changedon.com to keep a register it does not have; args: { name, url?, need? }. Kept privately, never published. The only tool that writes. */
export const requestSource = (args, options) =>
  call("request_source", args, options);

/** Names before 0.1.2, kept for existing code. */
export {
  listDayChanges as changesOn,
  getSourceVersion as stateOn,
  compareSourceDays as changesBetween,
  listSourceChanges as latestChanges,
  checkValuePresence as presentOn,
  getSourceRows as rowsOn,
  listEntityChanges as entityChanges,
  listTopicChanges as topicChanges,
  getPublicationLag as publicationLag,
  listDocumentChanges as documentChanges,
};

/** Read the JSON-RPC messages of an HTTP answer of the MCP endpoint: plain JSON or an event stream. */
export function messagesOf(contentType, body) {
  if (!body.trim()) return [];
  if (String(contentType).includes("text/event-stream"))
    return body
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => JSON.parse(l.slice(5)));
  return [JSON.parse(body)];
}

/** Forward one JSON-RPC message to the remote MCP endpoint; returns the messages to write back. */
export async function forward(
  message,
  { fetch: send = fetch, endpoint = MCP_ENDPOINT } = {},
) {
  try {
    const response = await send(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "user-agent": USER_AGENT,
      },
      body: JSON.stringify(message),
    });
    return messagesOf(
      response.headers.get("content-type"),
      await response.text(),
    );
  } catch (error) {
    return message.id === undefined
      ? []
      : [
          {
            jsonrpc: "2.0",
            id: message.id,
            error: {
              code: -32000,
              message: `changedon.com unreachable: ${error.message}`,
            },
          },
        ];
  }
}
