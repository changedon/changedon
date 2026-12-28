// The calls to changedon.com, answered from memory.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ask } from './calendar.mjs';

const BURST = 'too many calls in a short time from this address range: at most 30 in 10 seconds. Retry in 2 seconds.';
const HOURLY = 'hourly limit reached for this address: 1000 calls per clock hour. Calls are accepted again in 2629 seconds, at 17:00 UTC.';

function world(...answers) {
	const waited = [];
	const fetch = async () => {
		const error = answers.shift();
		return { ok: !error, status: error ? 429 : 200, json: async () => (error ? { error } : { result: 'read' }) };
	};
	return { fetch, userAgent: 't', wait: async (ms) => waited.push(ms), waited };
}

test('too many calls at once is waited out', async () => {
	const there = world(BURST, BURST, null);
	assert.equal(await ask('list_topics', {}, there), 'read');
	assert.deepEqual(there.waited, [3000, 4000]);
});

test('the hourly limit, and a burst that lasts, are errors', async () => {
	const hourly = world(HOURLY);
	await assert.rejects(ask('list_topics', { source: 's' }, hourly), /s: hourly limit/);
	assert.deepEqual(hourly.waited, []);
	await assert.rejects(ask('list_topics', { source: 's' }, world(...Array(9).fill(BURST))), /too many calls/);
});
