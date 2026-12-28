// Prices alone: answers of changedon.com written by hand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sidesOf, priceRises } from './prices.mjs';
import { modelsIn } from './references.mjs';
import { told } from './finding.mjs';

const TODAY = '2026-12-28';
const row = (provider, id, changed, date = '2026-12-20', change = 'modified') => ({ change, date, key: { provider, key: id }, changed, page: 'https://changedon.com/p/', url: `https://changedon.com/p/#${id}` });
const moved = (column, before, after) => ({ [column]: { before, after } });

/** Answers from memory: the changed rows, two by two, and the second list as { id: [input, output] } per token. */
function world(rows, second) {
	const asked = [];
	const fetch = async (address) => {
		const url = new URL(address);
		asked.push(url);
		const param = (name) => url.searchParams.get(name);
		const offset = Number(param('offset'));
		const own = rows.filter((r) => r.key.provider === param('query'));
		const prices = second[param('value')];
		const result = url.pathname.endsWith('/search_changes')
			? { rows: own.slice(offset, offset + 2), next_offset: offset + 2 < own.length ? offset + 2 : null }
			: { readable: true, columns: ['key', 'input_cost_per_token', 'output_cost_per_token'], rows: prices ? [[param('value'), ...prices]] : [], next_offset: null };
		return { ok: true, status: 200, json: async () => ({ result }) };
	};
	return { fetch, userAgent: 't', asked };
}

test('a price that rose is told with both values and the day', async () => {
	const there = world([row('openai', 'gpt-x', { ...moved('cost.input', '0.2', '0.4'), ...moved('cost.output', '1.2', '1.2') })], { 'gpt-x': ['4e-7', '0.0000012'] });
	const rises = await priceRises(TODAY, there);
	const rise = rises.get('gpt-x');
	assert.equal(rise.key, 'price/openai/gpt-x/input:0.2-0.4');
	assert.equal(sidesOf(rise.moves, 'after'), 'input $0.4 per million tokens');
	const finding = { fact: rise.key, name: rise.name, publisher: rise.publisher, ends: false, old: sidesOf(rise.moves, 'before'), new: sidesOf(rise.moves, 'after'), from: rise.date, announced: false, days: -8, page: rise.page, proof: null, gesture: 'issue', places: [{ path: 'a.py', line: 3 }] };
	const issue = told(finding, TODAY);
	assert.equal(issue.title, 'gpt-x: input $0.2 per million tokens to input $0.4 per million tokens, since 2026-12-20');
	assert.match(issue.body, /\*\*gpt-x\*\* \(OpenAI, read on models\.dev\) is `input \$0\.4/);
	assert.match(issue.body, /Read on 2026-12-28: https:\/\/changedon\.com\/p\/#gpt-x/);
});

test('a lower price, a reseller, a new model and an unreadable price say nothing', async () => {
	const second = { a: ['1e-6', '1e-6'], b: ['1e-6', '1e-6'], c: ['1e-6', '1e-6'], d: ['1e-6', '1e-6'] };
	const rows = [row('openai', 'a', moved('cost.input', '2', '1')), row('reseller', 'b', moved('cost.input', '0.5', '1')), row('openai', 'c', undefined, '2026-12-20', 'added'), row('openai', 'd', moved('cost.input', '', '1')), row('openai', 'a', { 'limit.context': { before: '1', after: '2' } })];
	assert.equal((await priceRises(TODAY, world(rows, second))).size, 0);
});

test('a price the second list does not give, or gives otherwise, says nothing', async () => {
	const rows = [row('anthropic', 'claude-x', moved('cost.output', '5', '6'))];
	assert.equal((await priceRises(TODAY, world(rows, {}))).size, 0);
	assert.equal((await priceRises(TODAY, world(rows, { 'claude-x': ['1e-6', '5e-6'] }))).size, 0);
	assert.equal((await priceRises(TODAY, world(rows, { 'claude-x': ['1e-6', '6e-6'] }))).size, 1);
});

test('a price that rose then fell back says nothing, whatever the page it is on', async () => {
	const rows = [row('google', 'other', undefined), row('google', 'gemini-x', moved('cost.input', '2', '1'), '2026-12-22'), row('google', 'gemini-x', moved('cost.input', '1', '2'), '2026-12-20')];
	assert.equal((await priceRises(TODAY, world(rows, { 'gemini-x': ['1e-6', '1e-6'] }))).size, 0);
});

test('a price back where it was, one side that falls and an old rise say nothing', async () => {
	const second = { m: ['1e-6', '31e-6'], n: ['2e-6', '1e-6'], o: ['2e-6', '1e-6'] };
	const back = [row('openai', 'n', moved('cost.input', '2', '1'), '2026-12-10'), row('openai', 'n', moved('cost.input', '1', '2'), '2026-12-12')];
	const mixed = [row('openai', 'm', { ...moved('cost.input', '10', '1'), ...moved('cost.output', '30', '31') })];
	const old = [row('openai', 'o', moved('cost.input', '1', '2'), '2026-11-01')];
	assert.equal((await priceRises(TODAY, world([...back, ...mixed, ...old], second))).size, 0);
});

test('a rise undone then made again keeps its name', async () => {
	const second = { n: ['2e-6', '1e-6'] };
	const once = [row('openai', 'n', moved('cost.input', '1', '2'), '2026-12-10')];
	const again = [...once, row('openai', 'n', moved('cost.input', '2', '1'), '2026-12-12'), row('openai', 'n', moved('cost.input', '1', '2'), '2026-12-16')];
	assert.equal((await priceRises(TODAY, world(once, second))).get('n').key, (await priceRises(TODAY, world(again, second))).get('n').key);
});

test('a Gemini price holds for a file that calls the Gemini API, not Vertex AI', () => {
	const prices = new Map([['gemini-x-1', { host: 'gemini-api' }]]);
	const used = (text) => modelsIn('a.py', text, prices).used.length;
	assert.equal(used('import google.generativeai as genai\nmodel = "gemini-x-1"\n'), 1);
	assert.equal(used('vertexai.init()\nmodel = "gemini-x-1"\n'), 0);
	assert.equal(used('model = "gemini-x-1"\n'), 0);
});
