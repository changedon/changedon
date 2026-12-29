import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTRIBUTION, signed } from './attribution.mjs';
import { issueOf } from './issues.mjs';
import { pullOf } from './update.mjs';
import { openIssues, readInputs } from './watch.mjs';

const TODAY = '2026-12-29';
const ENDS = { fact: 's/x', name: 'x', publisher: 'p', ends: true, old: 'x', new: null, from: '2027-01-14', days: 16, page: 'p', proof: null, gesture: 'issue', places: [{ path: 'a.py', line: 1 }] };
const CHANGE = { ...ENDS, ends: false, old: '1', new: '2', gesture: 'pull request' };
const WHERE = { server: 'https://g', repository: 'o/r', sha: 'abc' };

test('the line names the action, and its link follows nobody', () => {
	const addresses = [...ATTRIBUTION.matchAll(/\]\(([^)]+)\)/g)].map((m) => new URL(m[1]));
	assert.deepEqual(addresses.map(({ href, search, hash }) => [href, search, hash]), [['https://github.com/changedon/changedon', '', '']]);
	assert.doesNotMatch(ATTRIBUTION, /!\[|<img/, 'no image, so no request when the issue is read');
});

test('an issue and a pull request end with it, and without it are what they were', () => {
	for (const make of [(o) => issueOf(ENDS, TODAY, { ...WHERE, ...o }), (o) => pullOf(CHANGE, TODAY, o)]) {
		const [on, off] = [make({ attribution: true }), make({ attribution: false })];
		assert.equal(on.body, `${off.body}\n\n${ATTRIBUTION}`);
		assert.equal(on.title, off.title);
		assert.ok(!off.body.includes(ATTRIBUTION));
		assert.doesNotMatch(off.body, /github\.com\/changedon\/changedon\)/, 'no link to the action itself');
	}
});

test('the issue of a register has it once, or not at all', async () => {
	for (const attribution of [true, false]) {
		const sent = [];
		const fetch = async (url, { method, body }) => ({ ok: true, json: async () => (method === 'POST' ? sent.push(JSON.parse(body)) : []) });
		const inputs = { ...readInputs({ INPUT_ATTRIBUTION: String(attribution), INPUT_ISSUE: 'true' }), repository: 'o/r', github: 'https://g' };
		await openIssues(inputs, [{ source: 's', name: 'n', publisher: 'p', date: TODAY, page: 'p', proof: null }], { fetch });
		assert.equal(sent[0].body.split(ATTRIBUTION).length - 1, attribution ? 1 : 0);
	}
});

test('it is a yes or a no', () => {
	assert.throws(() => readInputs({ INPUT_ATTRIBUTION: 'none' }), /attribution must be true or false/);
	assert.deepEqual(signed({ title: 't', body: 'b' }, { attribution: false }), { title: 't', body: 'b' });
});
