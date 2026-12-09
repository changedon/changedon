/** Client for changedon.com: the daily change history of public registers and open data sets. */

export const BASE = 'https://changedon.com';
export const MCP_ENDPOINT = `${BASE}/mcp`;
export const VERSION = '0.1.1';
export const USER_AGENT = `changedon-npm/${VERSION}`;
export const TOOLS = ['list_sources', 'search_changes', 'changes_on', 'state_on', 'changes_between', 'latest_changes', 'present_on', 'entity_changes', 'topic_changes', 'publication_lag'];

/** Call one tool of the REST API; returns the parsed answer, throws on an error answer. */
export async function call(tool, args = {}, { fetch: send = fetch, base = BASE } = {}) {
	if (!TOOLS.includes(tool)) throw new Error(`unknown tool ${tool}; tools: ${TOOLS.join(', ')}`);
	const query = new URLSearchParams(Object.entries(args).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));
	const response = await send(`${base}/api/v1/${tool}${query.size ? `?${query}` : ''}`, { headers: { accept: 'application/json', 'user-agent': USER_AGENT } });
	const answer = await response.json();
	if (!response.ok || answer.error) throw new Error(answer.error ?? `HTTP ${response.status}`);
	return answer;
}

/** The source identifiers, with name, publisher and jurisdiction. */
export const listSources = (query, options) => call('list_sources', { query }, options);
/** The changed rows of every register that carry the words, newest first; filters: from, to, source, topic, kind. */
export const searchChanges = (query, filters = {}, options) => call('search_changes', { ...filters, query }, options);
/** Every register that changed on one day (the last kept day by default), with its counts; filters: topic, country. */
export const changesOn = (date, filters = {}, options) => call('changes_on', { ...filters, date }, options);
/** The version kept on a day, with its SHA-256. */
export const stateOn = (source, date, options) => call('state_on', { source, date }, options);
/** Rows added, modified and removed between two days. */
export const changesBetween = (source, from, to, options) => call('changes_between', { source, from, to }, options);
/** The last days a source changed, with counts and SHA-256. */
export const latestChanges = (source, days, options) => call('latest_changes', { source, days }, options);
/** Whether an exact value is in the version kept on a day. */
export const presentOn = (source, value, date, options) => call('present_on', { source, value, date }, options);
/** The changed rows that carry a LEI, a SEC CIK or a SIREN, in every register. */
export const entityChanges = (scheme, id, options) => call('entity_changes', { scheme, id }, options);
/** The latest changes of all the registers of one topic. */
export const topicChanges = (topic, options) => call('topic_changes', { topic }, options);
/** The days between a date written in a row and the day the row appeared. */
export const publicationLag = (source, options) => call('publication_lag', { source }, options);

/** Read the JSON-RPC messages of an HTTP answer of the MCP endpoint: plain JSON or an event stream. */
export function messagesOf(contentType, body) {
	if (!body.trim()) return [];
	if (String(contentType).includes('text/event-stream')) return body.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));
	return [JSON.parse(body)];
}

/** Forward one JSON-RPC message to the remote MCP endpoint; returns the messages to write back. */
export async function forward(message, { fetch: send = fetch, endpoint = MCP_ENDPOINT } = {}) {
	try {
		const response = await send(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': USER_AGENT }, body: JSON.stringify(message) });
		return messagesOf(response.headers.get('content-type'), await response.text());
	} catch (error) {
		return message.id === undefined ? [] : [{ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: `changedon.com unreachable: ${error.message}` } }];
	}
}
