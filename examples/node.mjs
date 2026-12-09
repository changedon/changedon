// node examples/node.mjs  (Node 18 or later, no dependency)
const BASE = 'https://changedon.com/api/v1';

async function call(tool, params = {}) {
	const response = await fetch(`${BASE}/${tool}?${new URLSearchParams(params)}`);
	const body = await response.json();
	if (!response.ok) throw new Error(body.error ?? response.statusText);
	return body.result;
}

const sources = await call('list_sources', { query: 'crypto' });
console.log(sources.count, 'sources');
console.log(await call('latest_changes', { source: 'amf-psan', days: 5 }));
