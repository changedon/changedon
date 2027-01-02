// Repositories, answers of changedon.com and a GitHub written by hand: nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { told } from '../client/src/check/finding.mjs';
import { marksIn, placesInJson } from '../client/src/check/marks.mjs';
import { edited } from '../client/src/check/marked.mjs';
import { branchOf } from '../client/src/check/telling.mjs';
import { isRounded, judgeDate, judgeNumber, numbersIn } from '../client/src/check/values.mjs';
import { watch } from './watch.mjs';

const NOW = new Date('2026-12-28T10:00:00Z');
const MARK = 'changedon:';
const VALUES = {
	'fr-smic-hourly-gross': { unit: 'EUR per hour', value: '12.51', since: '2026-12-01', previous: { value: '12.31' } },
	'fr-aah-maximum': { unit: 'EUR per month', value: '1041.59', since: '2026-04-01', previous: null },
	'ecb-deposit-facility-rate': { unit: 'percent per year', value: '2.75', since: '2026-12-23', previous: { value: '2.5' } },
	'gb-minimum-wage': { unit: 'GBP per hour', value: '12.71', since: '2026-04-01', previous: null, next: { value: '13.21', from: '2027-04-01' } },
	'fr-pel-rate': { unit: 'percent per year', value: '2', since: '2026-01-01', since_is_minimum: true, previous: null },
	'fr-rsa-single-person': { unit: 'EUR per month', readable: false, value: null, since: null }
};
const DAYS = [
	{ source: 'ia-retraits-modeles-openai', id: 'gpt-4o', date: '2027-01-14', label: 'GPT-4o', name: 'OpenAI models', page: 'https://changedon.com/m/' },
	{ source: 'ia-retraits-modeles-openai', id: 'twice', date: '2027-01-14', name: 'n', page: 'p' },
	{ source: 'ia-retraits-modeles-openai', id: 'twice', date: '2027-02-14', name: 'n', page: 'p' },
	{ source: 'ia-retraits-modeles-openai', id: 'vague', date: '2027-Q1', precision: 'quarter', first_day: '2027-01-01', last_day: '2027-03-31', name: 'n', page: 'p' }
];

/** changedon.com and one GitHub repository; `pulls` and `branches` are its state, `asked` every address called. */
function world(root, { values = VALUES, days = DAYS, pulls = [], refuse = () => null, moved = false, relay = null, refusal = 'refused' } = {}) {
	const asked = [];
	const branches = new Map(pulls.map((p) => [p.branch, /<!-- commit (\w+) -->/.exec(p.body)?.[1] ?? 'sha']));
	const trees = [];
	const commits = new Map();
	const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	const answer = (value, status = 200) => ({ ok: status < 300, status, json: async () => value });
	const changedon = (url) => {
		if (url.pathname.endsWith('list_scheduled_changes')) return answer({ result: { scheduled: days.filter((d) => d.source === url.searchParams.get('source')), sources_read: [{ proof: { page: 'https://changedon.com/proof/d/' } }], sources_not_read: [], next_offset: null, cite: { text: `OpenAI models (${relay ?? 'OpenAI'}), change history kept by ChangedOn` } } });
		if (url.pathname.endsWith('get_source_rows')) return answer({ result: { readable: true, columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null } });
		const reference = url.searchParams.get('reference');
		if (!reference) return answer({ result: { reference: null, references: Object.keys(values).map((r) => ({ reference: r })) } });
		return answer({ result: { reference, name: `Name of ${reference}`, publisher: 'Publisher', readable: true, state: 'single_source', cite: { url: `https://changedon.com/${reference}/` }, proof: { page: 'https://changedon.com/proof/v/' }, ...values[reference] } });
	};
	const routes = {
		'GET ': () => ({ default_branch: 'main' }),
		'GET /git/ref/heads/main': () => ({ object: { sha: moved ? 'other' : git('rev-parse', 'HEAD') } }),
		'GET /git/matching-refs/heads/changedon/': () => [...branches.keys()].map((b) => ({ ref: `refs/heads/${b}` })),
		'POST /git/trees': (body) => ({ sha: `tree${trees.push(body)}` }),
		'POST /git/commits': (body) => commits.set(`c${commits.size}`, body) && { sha: `c${commits.size - 1}` },
		'POST /git/refs': (body) => branches.set(body.ref.replace('refs/heads/', ''), body.sha) && {},
		'POST /pulls': (body) => {
			const pull = { number: pulls.length + 1, node_id: `id${pulls.length + 1}`, state: 'open', merged_at: null, ...body, base: { ref: body.base }, branch: body.head, comments: [] };
			pulls.push(pull);
			return pull;
		}
	};
	const github = (url, { method, body }) => {
		const sent = body ? JSON.parse(body) : null;
		if (url.pathname === '/graphql') {
			pulls.find((p) => p.node_id === sent.variables.id).draft = false;
			return answer({ data: {} });
		}
		const route = `${method} ${url.pathname.replace('/repos/o/r', '')}`;
		const refused = refuse(route, sent);
		if (refused) return answer({ message: refusal }, refused);
		if (routes[route]) return answer(routes[route](sent));
		if (route === 'GET /pulls') {
			const branch = url.searchParams.get('head').replace('o:', '');
			return answer(pulls.filter((p) => p.branch === branch && ['all', p.state].includes(url.searchParams.get('state'))));
		}
		if (route === 'GET /issues') return answer(pulls.filter((p) => p.labels?.includes('changedon')).map((p) => ({ ...p, pull_request: { merged_at: p.merged_at } })));
		if (route.startsWith('GET /git/ref/heads/changedon/')) return answer({ object: { sha: branches.get(route.slice('GET /git/ref/heads/'.length)) } });
		if (route.startsWith('GET /git/commits/')) return answer(commits.get(route.split('/').at(-1)) ?? { message: 'chore: set a to b' });
		if (route.startsWith('PATCH /git/refs/heads/')) return answer(branches.set(route.slice('PATCH /git/refs/heads/'.length), sent.sha) && {});
		const number = Number(/\/(?:pulls|issues)\/(\d+)/.exec(route)?.[1]);
		if (route.endsWith('/comments')) pulls[number - 1].comments.push(sent.body);
		else if (route.endsWith('/labels')) pulls[number - 1].labels = sent.labels;
		else if (method === 'GET' && number) {
			const { pending, ...pull } = pulls[number - 1];
			delete pulls[number - 1].pending;
			return answer(pending ? { ...pull, mergeable_state: 'unknown' } : pull);
		}
		else if (method === 'PATCH') Object.assign(pulls[number - 1], sent);
		else if (method === 'DELETE') return branches.delete(url.pathname.split('/heads/')[1]) && answer(null, 204);
		else throw new Error(`not expected: ${route}`);
		return answer({});
	};
	const fetch = async (address, options = {}) => {
		const url = new URL(address);
		asked.push(url);
		return url.hostname === 'changedon.com' ? changedon(url) : github(url, options);
	};
	return { fetch, pulls, branches, trees, commits, asked };
}

function repository(t, files) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	for (const [name, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		fs.writeFileSync(path.join(root, name), text);
	}
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root });
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x', '--no-verify');
	return root;
}

const run = (root, there, vars = {}, now = NOW) => watch({ INPUT_ISSUE: 'true', INPUT_PULL_REQUEST: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: root, ...vars }, { fetch: there.fetch, now, wait: async () => {} });
/** What one file becomes, or the reason it stays. */
async function becomes(t, name, text, options) {
	const root = repository(t, { [name]: text });
	const there = world(root, options);
	const result = await run(root, there);
	return there.trees[0]?.tree[0].content ?? result.warnings.map((a) => a.reason).join(' / ');
}

test('an outdated value opens one pull request, with the old, the new, the day, the publisher and the proof', async (t) => {
	const root = repository(t, { 'src/pay.js': `const HOURS = 35;\nconst SMIC = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root);
	const result = await run(root, there);
	assert.equal(there.pulls.length, 1);
	const [pull] = there.pulls;
	assert.equal(pull.title, 'fr-smic-hourly-gross: 12.31 to 12.51, since 2026-12-01');
	assert.equal(pull.head, 'changedon/fr-smic-hourly-gross/12.51');
	assert.equal(pull.base.ref, 'main');
	assert.equal(pull.draft, false);
	assert.deepEqual(pull.labels, ['changedon']);
	assert.match(pull.body, /is `12\.51` since 2026-12-01; before: `12\.31`\.\n/);
	for (const part of ['(Publisher)', '`src/pay.js:2`', '`12.31`', '`12.51`', 'since 2026-12-01', 'https://changedon.com/fr-smic-hourly-gross/', 'https://changedon.com/proof/v/']) assert.ok(pull.body.includes(part), part);
	assert.equal(there.trees[0].tree[0].content, `const HOURS = 35;\nconst SMIC = 12.51; // ${MARK} fr-smic-hourly-gross\n`);
	assert.match(pull.body, /Is this value wrong\? \[Report it\]\(https:\/\/github\.com\/changedon\/changedon\/issues\/new\?title=Wrong%20value%3A%20fr-smic-hourly-gross%2C%2012\.51\)/);
	assert.equal(there.trees[0].tree[0].mode, '100644');
	assert.equal(result.changed, true);
	assert.equal(result.failed, false);
	assert.ok(!there.asked.some((url) => url.href.includes('12.31')), 'the value held is not sent');
});

test('a value that is pending, read once, relayed, or said without a state is never written', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	for (const state of ['pending', 'read_once', 'relayed', undefined]) {
		const there = world(root, { values: { ...VALUES, 'fr-smic-hourly-gross': { ...VALUES['fr-smic-hourly-gross'], state } } });
		const result = await run(root, there);
		assert.deepEqual([there.pulls, there.commits.size], [[], 0], String(state));
		assert.match(result.summary, state ? new RegExp(`changedon\\.com (?:says "${state}"|\\(${state}\\))`) : /does not say how this value was checked/);
	}
	const confirmed = world(root, { values: { ...VALUES, 'fr-smic-hourly-gross': { ...VALUES['fr-smic-hourly-gross'], state: 'confirmed' } } });
	await run(root, confirmed);
	assert.equal(confirmed.pulls.length, 1);
});

test('a value that changed between the reading and the writing is not written', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root);
	const { fetch } = there;
	let reads = 0;
	there.fetch = async (address, options) => {
		const answer = await fetch(address, options);
		if (!new URL(address).searchParams.has('reference')) return answer;
		reads += 1;
		return reads < 2 ? answer : { ...answer, json: async () => ({ result: { ...(await answer.json()).result, value: '12.31' } }) };
	};
	const result = await run(root, there);
	assert.deepEqual([reads, there.pulls], [2, []]);
	assert.match(result.summary, /gave another value when asked again/);
});

test('a second run opens nothing; a closed or merged pull request is not proposed again', async (t) => {
	const root = repository(t, { 'a.py': `SMIC = 12.31  # ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root);
	await run(root, there);
	assert.deepEqual((await run(root, there)).pulls, []);
	there.pulls[0].state = 'closed';
	there.branches.clear();
	const third = await run(root, there);
	assert.equal(there.pulls.length, 1);
	assert.match(third.summary, /#1 was closed: the same change is not proposed again/);
});

test('without a mark nothing moves, and only the open issues are read', async (t) => {
	const root = repository(t, { 'a.js': 'const SMIC = 12.31;\n', 'b.md': 'SMIC: 12,31 €\n' });
	const there = world(root);
	const result = await run(root, there);
	assert.deepEqual([result.changed, there.pulls], [false, []]);
	assert.ok(there.asked.every((url) => (url.hostname === 'changedon.com' ? !url.pathname.endsWith('check_reference_value') : url.pathname === '/repos/o/r/issues')));
	assert.match(result.summary, /^Nothing to tell/);
});

test('a pull request someone worked on stays open when the value changes again; a merged one does not hide a new place', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const newer = { ...VALUES, 'fr-smic-hourly-gross': { unit: 'EUR per hour', value: '12.8', since: '2027-01-01', previous: { value: '12.51' } } };
	const there = world(root);
	await run(root, there);
	const later = world(root, { pulls: there.pulls, values: newer });
	later.branches.set(there.pulls[0].branch, 'hand');
	const result = await run(root, later, {}, new Date('2027-01-02T10:00:00Z'));
	assert.deepEqual(there.pulls.map((p) => p.state), ['open', 'open']);
	assert.match(result.summary, /it holds other commits/);
	const merged = world(root);
	await run(root, merged);
	Object.assign(merged.pulls[0], { state: 'closed', merged_at: '2026-12-28' });
	await run(root, merged);
	assert.equal(merged.pulls.length, 2);
});

test('a page whose tag holds the same number is left as it is, and the end of a list is no mark', async (t) => {
	assert.match(await becomes(t, 'a.html', `<table>\n<!-- ${MARK} fr-smic-hourly-gross -->\n<td data-v="12.31">12,31 €</td>\n`), /several numbers/);
	const list = `// ${MARK} public-holidays-fr/2027\n'2027-01-01',\n// ${MARK} end\nconst smic = 12.31; // ${MARK} fr-smic-hourly-gross\n`;
	assert.match(await becomes(t, 'a.js', list), /12\.51/);
});

test('a pull request opens without being asked for when the job may write, and "false" opens none', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root);
	const result = await run(root, there, { INPUT_PULL_REQUEST: 'auto' });
	assert.deepEqual([there.pulls.length, there.pulls[0].merged_at ?? null, result.failed], [1, null, false]);
	assert.doesNotMatch(result.summary, /Pull requests are off/);
	for (const written of ['false', '']) {
		const off = world(root);
		const shown = await run(root, off, { INPUT_PULL_REQUEST: written });
		assert.deepEqual([off.pulls, off.trees, shown.changes[0].new], [[], [], '12.51']);
		assert.match(shown.summary, /Pull requests are off: 1 correction shown here/);
	}
});

test('without the permissions, a job that did not ask for pull requests shows the correction and stays green', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	for (const refused of ['GET /pulls', 'POST /git/trees', 'POST /pulls']) {
		const there = world(root, { refuse: (route) => (route === refused ? 403 : null), refusal: 'Resource not accessible by integration' });
		const result = await run(root, there, { INPUT_PULL_REQUEST: 'auto' });
		assert.deepEqual([there.pulls, there.branches.size, result.failed, result.errors], [[], 0, false, []], refused);
		assert.match(result.summary, /Pull requests are off: 1 correction shown here/, refused);
		assert.equal((await run(root, world(root, { refuse: (route) => (route === refused ? 403 : null) }))).failed, true, refused);
	}
	for (const [status, refusal] of [[500, 'down'], [403, 'Repository rule violations found'], [403, 'API rate limit exceeded']]) {
		const result = await run(root, world(root, { refuse: (route) => (route === 'POST /git/trees' ? status : null), refusal }), { INPUT_PULL_REQUEST: 'auto' });
		assert.equal(result.failed, true, refusal);
	}
});

test('an issue and a pull request have the same shape, and so do their findings', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const [marked] = (await run(root, world(root))).changes;
	const named = { ...marked, fact: 'l/gpt-4o', name: 'gpt-4o', ends: true, old: 'gpt-4o', new: null, from: '2027-01-14', announced: true, days: 17, gesture: 'issue', places: [{ path: 'b.js', line: 3 }] };
	const shape = (finding) => told(finding, '2026-12-28').body.split('\n').map((line) => line.replace(/`[^`]*`|yours to choose/g, '_'));
	assert.deepEqual(shape(marked).slice(1, 8), shape(named).slice(1, 8));
	assert.equal(told(marked, '2026-12-28').title, 'fr-smic-hourly-gross: 12.31 to 12.51, since 2026-12-01');
	assert.equal(told(named, '2026-12-28').title, 'gpt-4o ends on 2027-01-14');
	assert.match(told(named, '2026-12-28').body, /\| `b\.js:3` \| `gpt-4o` \| yours to choose \|/);
	assert.equal(marked.gesture, 'pull request');
	assert.deepEqual([marked.old, marked.new, marked.from, marked.publisher, marked.places], ['12.31', '12.51', '2026-12-01', 'Publisher', [{ path: 'a.js', line: 1, old: '12.31', new: '12.51' }]]);
});

test('a value in force gives a green summary', async (t) => {
	const root = repository(t, { 'a.yml': `# ${MARK} fr-smic-hourly-gross\nsmic: 12.51\n` });
	const there = world(root);
	const result = await run(root, there, { INPUT_FAIL_ON_CHANGE: 'true' });
	assert.match(result.summary, /^Nothing to tell[^\n]*\n\nMarked and up to date: 1\./);
	assert.deepEqual([result.failed, there.pulls.length], [false, 0]);
});

test('each type of file keeps its own way of writing', async (t) => {
	const smic = `${MARK} fr-smic-hourly-gross`;
	const aah = `${MARK} fr-aah-maximum`;
	const cases = [
		['a.ts', `const x: number = 12.310; /* ${smic} */\r\n`, `const x: number = 12.510; /* ${smic} */\r\n`],
		['a.ts', `// ${smic}\nexport const label = '12,31 €';\n`, `// ${smic}\nexport const label = '12,51 €';\n`],
		['a.tsx', `{/* ${smic} */}\n<Pay value={12.31} />\n`, `{/* ${smic} */}\n<Pay value={12.51} />\n`],
		['a.js', `const aah = 1_033.32; // ${aah}\n`, `const aah = 1_041.59; // ${aah}\n`],
		['a.js', `const re = /"/; const s = 12.31; // ${smic}\n`, `const re = /"/; const s = 12.51; // ${smic}\n`],
		['a.py', `X = Decimal("12.31")  # ${smic}\n`, `X = Decimal("12.51")  # ${smic}\n`],
		['a.yaml', `pay: "1 033,32 €" # ${aah}\n`, `pay: "1 041,59 €" # ${aah}\n`],
		['a.yaml', `aah: 1033.32 # ${aah}\n`, `aah: 1041.59 # ${aah}\n`],
		['a.html', `<p>\n<!-- ${aah} -->\n<b class="mt-4">1&nbsp;033,32&nbsp;&euro;</b>\n`, `<p>\n<!-- ${aah} -->\n<b class="mt-4">1&nbsp;041,59&nbsp;&euro;</b>\n`],
		['a.md', `| AAH | 1 033,32 € | <!-- ${aah} -->\n`, `| AAH | 1 041,59 € | <!-- ${aah} -->\n`],
		['a.md', `<!-- ${aah} -->\nThe allowance is €1,033.32.\n`, `<!-- ${aah} -->\nThe allowance is €1,041.59.\n`],
		['a.md', `<!-- ${aah} -->\nDer Betrag: 1.033,32 €.\n`, `<!-- ${aah} -->\nDer Betrag: 1.041,59 €.\n`],
		['a.js', `const s = '1\\u00a0033,32\\u00a0\\u20ac'; // ${aah}\n`, `const s = '1\\u00a0041,59\\u00a0\\u20ac'; // ${aah}\n`],
		['a.js', `const ecb = 2.5; // ${MARK} ecb-deposit-facility-rate\n`, `const ecb = 2.75; // ${MARK} ecb-deposit-facility-rate\n`],
		['a.md', `<!-- ${MARK} ecb-deposit-facility-rate -->\nTaux de dépôt : 2,50 %\n`, `<!-- ${MARK} ecb-deposit-facility-rate -->\nTaux de dépôt : 2,75 %\n`]
	];
	for (const [name, before, after] of cases) assert.equal(await becomes(t, name, before), after, before);
});

test('what is not certain is left as it is, and told', async (t) => {
	const smic = `${MARK} fr-smic-hourly-gross`;
	const aah = `${MARK} fr-aah-maximum`;
	const cases = [
		['a.js', `const cents = 1231; // ${smic}\n`, /another unit/],
		['a.js', `const smic = 1231; // ${smic}\n`, /too far from the one in force/],
		['a.js', `const rate = 0.025; // ${MARK} ecb-deposit-facility-rate\n`, /too far/],
		['a.js', `const smic = '12,31 $'; // ${smic}\n`, /unit/],
		['a.js', `const smic = '12,31 k€'; // ${smic}\n`, /unit/],
		['a.js', `const week = 12.31 * 35; // ${smic}\n`, /several numbers/],
		['a.js', `const x = 0x1f; // ${smic}\n`, /no value found|several numbers/],
		['a.js', `const x = 1.231e1; // ${smic}\n`, /no value found|several numbers/],
		['a.html', `<!-- ${smic} -->\n<p>12,31 € depuis le 1er juin 2026</p>\n`, /several numbers/],
		['a.md', `<!-- ${aah} -->\nAAH : 1 033 €\n`, /does not tell how to write 1041\.59/],
		['a.md', `<!-- ${aah} -->\nAAH : 1 042 €\n`, /written rounded, the exact value is 1041\.59/],
		['a.js', `// ${smic}\n\nconst smic = 12.31;\n`, /no value found/],
		['a.js', `const smic = 12.31; // ${MARK} fr-smic-monthly\n`, /unknown reference/],
		['a.js', `const smic = 12.31; // ${MARK} SMIC\n`, /not a reference/],
		['a.js', `const rsa = 640.5; // ${MARK} fr-rsa-single-person\n`, /no value in force could be read/],
		['a.js', `const s = "// ${smic}"; const x = 12.31;\n`, /not in a comment/],
		['a.go', `const smic = 12.31 // ${smic}\n`, /not read in this type of file/],
		['a.js', `// ${smic}\nconst x = 12.31; // ${aah}\n`, /several marks/],
		['.github/workflows/a.yml', `env:\n  SMIC: 12.31 # ${smic}\n`, /cannot change a workflow file/]
	];
	for (const [name, text, reason] of cases) assert.match(await becomes(t, name, text), reason, text);
});

test('the samples of a Markdown page hold no mark', () => {
	assert.deepEqual(marksIn('README.md', `\`\`\`html\n<!-- ${MARK} fr-smic-hourly-gross -->\n12,31\n\`\`\`\nor \`<!-- ${MARK} fr-aah-maximum -->\` 1\n`), []);
});

test('a JSON file is marked by a map next to it, and keeps its layout', async (t) => {
	const json = '{\n\t"aah": { "value": "1 033,32 €", "since": "2025-04-01" },\n\t"smic": [ 12.31 ],\n\t"other": 12.31\n}\n';
	const root = repository(t, { 'data/pay.json': json, 'data/pay.changedon.json': JSON.stringify({ '/aah/value': 'fr-aah-maximum', '/aah/since': 'fr-aah-maximum:since', '/smic/0': 'fr-smic-hourly-gross', '/none': 'fr-pel-rate' }) });
	const there = world(root);
	const result = await run(root, there);
	assert.equal(there.pulls.length, 2);
	assert.equal(there.trees[0].tree[0].content, json.replace('1 033,32', '1 041,59').replace('2025-04-01', '2026-04-01'));
	assert.equal(there.trees[1].tree[0].content, json.replace('[ 12.31 ]', '[ 12.51 ]'));
	assert.deepEqual(result.warnings.map((a) => a.reason), ['/none is not one value of the file']);
	assert.equal(placesInJson('{"a":1,"a":2}').get('/a'), null);
	assert.deepEqual([...placesInJson('{"a/b":[{"c":"x"}]}').keys()], ['/a~1b', '/a~1b/0', '/a~1b/0/c']);
});

test('the day of effect does not move when its value cannot be written', async (t) => {
	const root = repository(t, { 'a.js': `const cents = 1231; // ${MARK} fr-smic-hourly-gross\nconst since = '2026-06-01'; // ${MARK} fr-smic-hourly-gross:since\n` });
	const there = world(root);
	await run(root, there);
	assert.deepEqual(there.pulls, []);
});

test('an announced value waits in a draft, taken out of draft on its day', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 12.71; // ${MARK} gb-minimum-wage\n` });
	const there = world(root);
	const result = await run(root, there);
	const [pull] = there.pulls;
	assert.equal(pull.draft, true);
	assert.equal(pull.title, 'gb-minimum-wage: 12.71 to 13.21, in force from 2027-04-01');
	assert.match(pull.body, /draft until 2027-04-01\. Do not merge it before/);
	assert.match(result.summary, /\| 13\.21 \| 2027-04-01; before: 12\.71 \|/);
	await run(root, there, {}, new Date('2027-03-31T10:00:00Z'));
	assert.equal(pull.draft, true);
	const inForce = { ...VALUES, 'gb-minimum-wage': { unit: 'GBP per hour', value: '13.21', since: '2027-04-01', previous: { value: '12.71' } } };
	const later = world(root, { values: inForce, pulls: there.pulls });
	await run(root, later, {}, new Date('2027-04-01T10:00:00Z'));
	assert.equal(there.pulls.length, 1);
	assert.equal(pull.draft, false);
	assert.doesNotMatch(pull.body, /Do not merge/);
});

test('a file that already holds the announced value is not taken back', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 13.21; // ${MARK} gb-minimum-wage\n` });
	const there = world(root);
	const result = await run(root, there);
	assert.deepEqual(there.pulls, []);
	assert.match(result.summary, /already holds the value announced for 2027-04-01/);
});

test('without draft pull requests, an announced value is told and no branch is left', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 12.71; // ${MARK} gb-minimum-wage\n` });
	const there = world(root, { refuse: (route, body) => (route === 'POST /pulls' && body.draft ? 422 : null) });
	const result = await run(root, there);
	assert.match(result.summary, /it will be proposed that day/);
	assert.deepEqual([there.pulls.length, there.branches.size, result.failed], [0, 0, false]);
});

test('a newer value closes the pull request of the older one', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root);
	await run(root, there);
	const newer = world(root, { pulls: there.pulls, values: { ...VALUES, 'fr-smic-hourly-gross': { unit: 'EUR per hour', value: '12.8', since: '2027-01-01', previous: { value: '12.51' } } } });
	await run(root, newer, {}, new Date('2027-01-02T10:00:00Z'));
	assert.deepEqual(there.pulls.map((p) => p.state), ['closed', 'open']);
	assert.equal(there.pulls[0].comments.length, 1);
	assert.equal(newer.trees[0].tree[0].content.slice(0, 19), 'const smic = 12.80;');
});

test('a pull request GitHub refuses leaves no branch, and the job says what to allow', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root, { refuse: (route) => (route === 'POST /pulls' ? 403 : null) });
	const result = await run(root, there);
	assert.equal(result.failed, true);
	assert.match(result.errors[0], /pull-requests: write.*Allow GitHub Actions to create/);
	assert.equal(there.branches.size, 0);
});

test('nothing is written from another commit than the last one of the default branch, nor with issue: false', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const behind = world(root, { moved: true });
	assert.match((await run(root, behind)).summary, /not on the last commit of main/);
	const dry = world(root);
	assert.equal((await run(root, dry, { INPUT_ISSUE: 'false' })).changes[0].new, '12.51');
	assert.deepEqual([behind.trees, dry.trees], [[], []]);
	assert.ok(dry.asked.every((url) => url.hostname === 'changedon.com'));
});

test('when changedon.com does not answer, the marked values stay and the summary says so', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	for (const fetch of [async () => ({ ok: false, status: 429, json: async () => ({}) }), async () => Promise.reject(new Error('down'))]) {
		const result = await run(root, { fetch });
		assert.match(result.summary, /changedon\.com could not be read: (check_reference_value: )?(HTTP 429|down)/);
		assert.match(result.summary, /models and versions not read/);
		assert.doesNotMatch(result.summary, /Nothing to tell/);
		assert.match(result.summary, /^Part of the facts could not be read today/);
		assert.deepEqual([result.changes, result.pulls, result.failed], [[], [], false]);
	}
});

test('a day to come follows its list, in each way of writing a date', async (t) => {
	const mark = `${MARK} ia-retraits-modeles-openai/gpt-4o`;
	assert.equal(await becomes(t, 'a.js', `const end = '2027-01-10'; // gpt-4o, ${mark}\n`), `const end = '2027-01-14'; // gpt-4o, ${mark}\n`);
	assert.match(await becomes(t, 'a.js', `const end = '2027-01-10'; // ${MARK} ia-retraits-modeles-openai/twice\n`), /several days to come/);
	assert.match(await becomes(t, 'a.js', `const end = '2027-01-10'; // ${MARK} ia-retraits-modeles-openai/vague\n`), /the publisher gives no day: Q1 2027/);
	assert.match(await becomes(t, 'a.js', `const end = '2027-01-10'; // ${MARK} ia-retraits-modeles-openai/other\n`), /no day to come/);
	assert.match(await becomes(t, 'a.js', `const end = '2027-01-10'; // gpt-4o, ${mark}\n`, { relay: 'endoflife.date' }), /read on endoflife\.date, not at the publisher/);
	const written = (text, day) => {
		const judged = judgeDate(text, day);
		return judged.edit ? edited(text, [judged.edit]) : (judged.reason ?? 'same');
	};
	assert.equal(written('le 1er janvier 2027.', '2027-03-12'), 'le 12 mars 2027.');
	assert.equal(written('le 12 mars 2027', '2027-02-01'), 'le 1er février 2027');
	assert.equal(written('January 4, 2027', '2027-02-11'), 'February 11, 2027');
	assert.equal(written('4 January 2027', '2027-02-11'), '11 February 2027');
	assert.equal(written('14/01/2027', '2027-02-03'), '03/02/2027');
	assert.equal(written('01/14/2027', '2027-02-03'), '02/03/2027');
	assert.match(written('03/04/2027', '2027-02-03'), /two different days/);
	assert.match(written('2027-01-14T00:00:00Z', '2027-02-03'), /no date found/);
	assert.match(written('2027-01-14 to 2027-02-14', '2027-02-03'), /several dates/);
});

test('numbers with two readings are written only when one of them is near the value in force', () => {
	const written = (text, value, extra = {}) => {
		const judged = judgeNumber(numbersIn(text), { value, previous: null, next: null, unit: 'USD per year', ...extra });
		return judged.edit ? edited(text, [judged.edit]) : (judged.reason ?? 'same');
	};
	assert.equal(written('$16,100', '16500'), '$16,500');
	assert.equal(written('16,100', '16.5'), '16,500');
	assert.equal(written('1,099,999', '1234567'), '1,234,567');
	assert.equal(written('999.5', '1000'), 'the form written does not tell how to write 1000');
	assert.equal(written('1 050,00', '980.5'), '980,50');
	assert.equal(written('-0,50', '-0.25', { unit: 'percent' }), '-0,25');
	assert.match(written('0,50', '-0.5', { unit: 'percent' }), /too far/);
	assert.match(written('1.2.3', '1.5'), /no value found|several numbers/);
	assert.equal(isRounded('12.5', '12.51'), true);
	assert.equal(isRounded('12.3', '12.51'), false);
});

test('a value is written only where it stands alone as the value', async (t) => {
	const smic = `${MARK} fr-smic-hourly-gross`;
	const ecb = `${MARK} ecb-deposit-facility-rate`;
	const values = { ...VALUES, 'ecb-deposit-facility-rate': { unit: 'percent per year', value: '2.25', since: '2026-12-23', previous: { value: '2' } }, 'fr-aah-maximum': { unit: 'EUR per month', value: '1800', since: '2026-04-01', previous: { value: '1750' } } };
	const cases = [
		['a.js', `// const OLD = 12.31; // ${smic}\nconst WEEKS = 10;\n`, /alone in its comment/],
		['a.py', `# moved (${smic} there)\nWEEKS = 10\n`, /alone in its comment|not a reference/],
		['a.js', `/* ${smic}\n */ const smic = 12.31;\nconst other = 10;\n`, /spans several lines/],
		['a.html', `<b>10</b> <!-- note\n${smic} -->\n<b>12,31 €</b>\n`, /spans several lines/],
		['a.py', `RATE = 2.  # ${ecb}\n`, /no value found|several numbers/],
		['a.js', `const s = rate.toFixed(2); // ${ecb}\n`, /does not stand there/],
		['a.py', `s = round(rate, 2)  # ${ecb}\n`, /does not stand there/],
		['a.js', `const s = rates[2025]; // ${MARK} fr-aah-maximum\n`, /does not stand there/],
		['a.js', `const s = /a{2}/; // ${ecb}\n`, /does not stand there/],
		['a.js', `const s = label('12,31 €'); // ${smic}\n`, /does not stand there/],
		['a.js', `const week = 12.31 * HOURS; // ${smic}\n`, /does not stand there/],
		['a.yml', `image: node:12.3 # ${smic}\n`, /does not stand there/],
		['a.md', `## Plafond 2026 <!-- ${MARK} fr-aah-maximum -->\n`, /does not stand there/],
		['a.md', `2. Taux du PEL <!-- ${ecb} -->\n`, /does not stand there/],
		['a.md', `[Taux](https://x.org/fiche/2) <!-- ${ecb} -->\n`, /no value found/],
		['a.md', `- x\n\n    \`\`\`js\n    const a = 12.31; <!-- ${smic} -->\n    \`\`\`\n`, /^$/],
		['a.js', `const f = (s) => /\`/.test(s);\nconst u = \`\nconst a = 12.31; // ${smic}\n\`;\n`, /not in a comment/]
	];
	for (const [name, text, reason] of cases) assert.match(await becomes(t, name, text, { values }), reason, text);
	for (const [name, before, after] of [
		['a.py', `X = Decimal('2')  # ${ecb}\n`, null],
		['a.js', `const o = { smic: 12.31 }; // ${smic}\n`, `const o = { smic: 12.51 }; // ${smic}\n`],
		['a.js', `  12.31, // ${smic}\n`, `  12.51, // ${smic}\n`],
		['a.yml', `- 12.31 # ${smic}\n`, `- 12.51 # ${smic}\n`],
		['a.md', `The **€1,750** ceiling <!-- ${MARK} fr-aah-maximum -->\n`, `The **€1,800** ceiling <!-- ${MARK} fr-aah-maximum -->\n`]
	]) assert.equal(await becomes(t, name, before, { values }), after ?? 'the form written does not tell how to write 2.25', before);
});

test('another currency, a fraction, a glued label or a range is not a value to change', () => {
	const why = (text, unit = 'EUR per hour', extra = {}) => judgeNumber(numbersIn(text, { markup: true }), { value: '12.51', previous: '12.31', next: null, unit, ...extra });
	for (const text of ['12.31 CHF', 'CHF 12.31', '¥12.31', '12,31 zł', '&pound;12.31', '&#36;12.31', '**12,31** $', '12,31 centimes', 'US$12.31']) assert.match(why(text).reason ?? 'written', /unit written/, text);
	assert.match(why('US$12.31', 'CAD per hour').reason, /unit written/);
	assert.equal(why('CA$12.31', 'CAD per hour').edit.text, '12.51');
	assert.equal(why('**&euro;12.31**').edit.text, '12.51');
	assert.match(why('12.31 ½ %', 'percent').reason, /several numbers/);
	assert.match(why('Zone 1 950,00 €', 'EUR', { value: '980', previous: '950' }).reason, /separate two numbers|too far/);
	const day = (text) => judgeDate(text, '2026-12-01').reason;
	assert.match(day('Monday, June 1, 2026'), /day of the week/);
	assert.match(day('14-16 March 2026'), /range/);
	assert.match(day('https://x.org/2026-05-05/a'), /address/);
});

test('a date in another comment of the line is not the marked one', async (t) => {
	assert.match(await becomes(t, 'a.js', `/* checked 2026-05-05 */ day(); // ${MARK} fr-smic-hourly-gross:since\n`), /no date found/);
	assert.match(await becomes(t, 'a.js', `const from = '2027-04-01'; // ${MARK} gb-minimum-wage:since\n`), /already holds the value announced/);
});

test('one change is one pull request, even when the publisher dates it otherwise later', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 12.71; // ${MARK} gb-minimum-wage\n` });
	const there = world(root);
	await run(root, there);
	there.pulls[0].state = 'closed';
	const dated = (since, extra = {}) => world(root, { pulls: there.pulls, values: { ...VALUES, 'gb-minimum-wage': { unit: 'GBP per hour', value: '13.21', since, previous: { value: '12.71' }, ...extra } } });
	for (const later of [dated('2027-04-02'), dated('2027-04-01', { since_is_minimum: true })]) assert.match((await run(root, later, {}, new Date('2027-04-03T10:00:00Z'))).summary, /not proposed again/);
	assert.equal(there.pulls.length, 1);
	await run(root, dated('2028-04-01'), {}, new Date('2028-04-03T10:00:00Z'));
	assert.equal(there.pulls.length, 2);
});

test('two references never share a branch', () => {
	const names = ['s-x/m@1', 's-x/m-1', 's-x/m_1'].map((reference) => branchOf({ fact: reference, new: '2027-01-14' }));
	assert.equal(new Set(names).size, 3);
	assert.equal(names[1], 'changedon/s-x/m-1/2027-01-14');
});

test('an open pull request someone worked on is not rewritten: a file marked since is told', async (t) => {
	const files = { 'a.js': `const wage = 12.71; // ${MARK} gb-minimum-wage\n` };
	const there = world(repository(t, files));
	const first = repository(t, files);
	await run(first, world(first, { pulls: there.pulls }));
	const root = repository(t, { ...files, 'b.js': files['a.js'] });
	const values = { ...VALUES, 'gb-minimum-wage': { unit: 'GBP per hour', value: '13.21', since: '2027-04-01', previous: { value: '12.71' } } };
	const worked = world(root, { pulls: there.pulls, values });
	worked.branches.set(there.pulls[0].branch, 'hand');
	const result = await run(root, worked, {}, new Date('2027-04-01T10:00:00Z'));
	assert.equal(there.pulls[0].draft, false);
	assert.match(there.pulls[0].body, /now in force/);
	assert.doesNotMatch(there.pulls[0].body, /b\.js/);
	assert.match(result.summary, /#1 is open without every mark of b\.js/);
});

test('when only the day of effect is outdated, the title tells the day', async (t) => {
	const root = repository(t, { 'a.js': `const since = '2026-06-01'; // ${MARK} fr-smic-hourly-gross:since\n` });
	const there = world(root);
	await run(root, there);
	assert.equal(there.pulls[0].title, 'fr-smic-hourly-gross: 12.51, since 2026-12-01');
});

test('a draft follows the day when the publisher moves it', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 12.71; // ${MARK} gb-minimum-wage\nconst from = '2026-04-01'; // ${MARK} gb-minimum-wage:since\n` });
	const there = world(root);
	await run(root, there);
	const values = { ...VALUES, 'gb-minimum-wage': { ...VALUES['gb-minimum-wage'], next: { value: '13.21', from: '2027-07-01' } } };
	const moved = { ...VALUES };
	Object.assign(VALUES, values);
	try {
		await run(root, there);
		assert.deepEqual(there.pulls.map((p) => [p.state, p.draft]), [['open', true]]);
		assert.match(there.pulls[0].title, /in force from 2027-07-01/);
		assert.match(there.trees.at(-1).tree[0].content, /13\.21.*\n.*2027-07-01/);
		assert.deepEqual((await run(root, there)).pulls, []);
		Object.assign(VALUES, moved);
		there.commits.set('hand', { message: 'docs: finish the page' });
		there.branches.set(there.pulls[0].branch, 'hand');
		assert.match((await run(root, there)).summary, /#1 holds other commits and tells another day/);
		assert.equal(there.trees.length, 2);
	} finally {
		Object.assign(VALUES, moved);
	}
});

test('a mark added to a file of a pull request someone worked on is told', async (t) => {
	const line = `const wage = 12.71; // ${MARK} gb-minimum-wage\n`;
	const one = repository(t, { 'a.js': line });
	const there = world(one);
	await run(one, there);
	const two = repository(t, { 'a.js': line + line });
	const worked = world(two, { pulls: there.pulls });
	worked.branches.set(there.pulls[0].branch, 'hand');
	assert.match((await run(two, worked)).summary, /#1 is open without every mark of a\.js/);
});

test('a setting, an operand, a rank, a year or a word next to the number keeps the line as it is', async (t) => {
	const values = { ...VALUES, 'fr-pel-rate': { unit: 'percent per year', value: '2.25', since: '2026-01-01', previous: { value: '2' } }, 'fr-aah-maximum': { unit: 'EUR per month', value: '1800', since: '2026-04-01', previous: { value: '1750' } } };
	const pel = `${MARK} fr-pel-rate`;
	const smic = `${MARK} fr-smic-hourly-gross`;
	const cases = [
		['a.js', `const o = { maximumFractionDigits: 2 }; // ${pel}\n`],
		['a.py', `    indent=2,  # ${pel}\n`],
		['a.js', `const o = { currency: 'USD', value: 12.31 }; // ${smic}\n`],
		['a.tsx', `<Pay value={12.31} currency="USD" /> {/* ${smic} */}\n`],
		['a.js', `const SMIC_USD = 12.31; // ${smic}\n`],
		['a.yml', `usd: 12.31 # ${smic}\n`],
		['a.js', `const o = { value: rate, decimal: 2 }; // ${pel}\n`],
		['a.js', `const o = { value: rate, shown: 2 }; // ${pel}\n`],
		['a.jsx', `<Grid cols={2} /> {/* ${pel} */}\n`],
		['a.jsx', `<Rate digits={2} /> {/* ${pel} */}\n`],
		['a.js', `for (let i = 12.31; i < n; i++) x(); // ${smic}\n`],
		['a.js', `const x = isMinor ? base : 12.31; // ${smic}\n`],
		['a.js', `const x = hours * Number('12.31'); // ${smic}\n`],
		...['12.31 usd', 'usd 12.31', '12.31 US dollars', '12.31 Swiss francs', 'USD: 12.31', 'Montant ($) : 12,31', 'kr 12.31', '12,31 heures', 'en k€ : 12,31', 'Node 12.31', '| USD | 12.31 |', 'en usd : 12,31', 'Dirhams : 12,31', 'kEUR : 12,31', "en milliers d'euros : 12,31", 'Version : 12.31'].map((text) => ['a.md', `${text} <!-- ${smic} -->\n`]),
		['a.md', `## 2 Taux <!-- ${pel} -->\n`],
		['a.md', `| 2 | PEL | <!-- ${pel} -->\n`],
		['a.md', `Année : 2026 <!-- ${MARK} fr-aah-maximum -->\n`],
		['a.html', `<!-- ${smic} --><img\n height="12.31"> <!-- ${smic} -->\n`]
	];
	for (const [name, text] of cases) {
		const root = repository(t, { [name]: text });
		const there = world(root, { values });
		const { warnings } = await run(root, there);
		assert.deepEqual([there.trees, warnings.length > 0], [[], true], text);
	}
});

test('a day of the week, a range or an address keeps its date', () => {
	for (const text of ['**lundi** 1 juin 2026', '<b>lundi</b> 1 juin 2026', '2026-06-01 (Monday)', 'du 1er au 3 mars 2026', 'between 14 and 16 March 2026', '?d=2025-01-14', 'rates.2025-01-14.json', '2026-06-01 (Mon)', 'lun. 1 juin 2026', 'du premier au 3 mars 2026', '1st to 5 June 2026', 'June 1 to 2026-06-05', 'app:2025-01-14']) assert.ok(judgeDate(text, '2026-12-01').reason, text);
	assert.equal(judgeDate('SMIC (1er juin 2026), brut', '2026-12-01').edit.text, '1er décembre 2026');
});

test('ordinary lines are written', async (t) => {
	const smic = `${MARK} fr-smic-hourly-gross`;
	const lines = {
		'a.ts': ['export const SMIC = 12.31;', 'export const SMIC: number = 12.31;', '\tsmic: 12.31,', "\tlabel: '12,31 € brut',", "const smic = new Decimal('12.31');", 'const t = `Le SMIC est de 12,31 €`;', 'let a = 1, b;'.replace('1, b', '12.31'), 'return 12.31;', "{ name: 'SMIC', value: 12.31 },", '{ smic: 12.31, city: x },', 'const SMIC_EUR = 12.31;', '<Pay value={12.31} />'],
		'a.py': ['SMIC = 12.31', 'SMIC: float = 12.31', 'SMIC = Decimal("12.31")', '    "smic": 12.31,', '    smic=12.31,', 'TEXT = f"12,31 € de l’heure"'],
		'a.yml': ['smic: 12.31', '- 12.31', 'smic: "12.31"', 'label: 12,31 € par heure', "label: '€12.31/hour'", '    smic: 12.31'],
		'a.html': ['<p>Le SMIC est de <b>12,31 €</b> brut.</p>', '<td>12,31 €</td>', '<td>12.31</td>', '<li>SMIC : 12,31 euros</li>', '<p>EUR 12.31 per hour</p>'],
		'a.md': ['| SMIC | 12,31 € |', '| SMIC | 12.31 |', '- SMIC : 12,31 € brut de l’heure', 'The wage is €12.31.', 'SMIC: **12.31**', 'Le SMIC (12,31 €) en France']
	};
	const comment = { 'a.ts': `/* ${smic} */`, 'a.py': `# ${smic}`, 'a.yml': `# ${smic}` };
	for (const [name, written] of Object.entries(lines)) {
		for (const line of written) {
			const text = `${line} ${comment[name] ?? `<!-- ${smic} -->`}\n`;
			assert.equal(await becomes(t, name, text), text.replace(/12([.,])31/, (_, mark) => `12${mark}51`), text);
		}
	}
});

/** Changes a file of a repository and commits it. */
function commit(root, name, text) {
	fs.writeFileSync(path.join(root, name), text);
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root });
	git('add', '-A');
	git('commit', '-qm', 'y', '--no-verify');
}

test('an open pull request that lacks a mark or conflicts is written again, and what someone wrote in it stays', async (t) => {
	const line = `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n`;
	const root = repository(t, { 'a.js': line });
	const there = world(root);
	await run(root, there);
	const [pull] = there.pulls;
	pull.body += '\nMy note.';
	await run(root, there);
	assert.equal(there.trees.length, 1, 'nothing to write again');
	commit(root, 'b.js', line);
	const marked = await run(root, there);
	assert.deepEqual(there.trees[1].tree.map((entry) => entry.path), ['a.js', 'b.js']);
	assert.match(marked.pulls.join(), /written again: #1 .*, it was open without every mark of b\.js/);
	assert.match(pull.body, /\| `a\.js:1` \| `12\.31` \| `12\.51` \|\n\| `b\.js:1` \| `12\.31` \| `12\.51` \|\n\n[\s\S]*My note\.$/);
	commit(root, 'a.js', `const hours = 35;\n${line}`);
	await run(root, there);
	assert.equal(there.trees.length, 2, 'a branch only left behind is not written again');
	Object.assign(pull, { mergeable_state: 'dirty', pending: true });
	assert.match((await run(root, there)).pulls.join(), /it conflicted with main/);
	assert.match(there.trees[2].tree[0].content, /hours = 35;\nconst smic = 12\.51/);
	assert.match(pull.body, /`a\.js:2`/);
	assert.equal(there.pulls.length, 1);
	there.commits.set('hand', { message: 'chore: set fr-smic-hourly-gross to 12.51' });
	const own = there.branches.get(pull.branch);
	there.branches.set(pull.branch, 'hand');
	assert.match((await run(root, there)).summary, /#1 conflicts with main and holds other commits/, 'an amended commit is someone else\'s');
	there.branches.set(pull.branch, own);
	pull.base.ref = 'develop';
	await run(root, there);
	assert.equal(there.trees.length, 3, 'another target is left to who chose it');
});

test('a commit pushed while the action writes its own is kept', async (t) => {
	const line = `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n`;
	const root = repository(t, { 'a.js': line });
	const there = world(root);
	await run(root, there);
	commit(root, 'b.js', line);
	const { fetch } = there;
	const pushed = { ...there, fetch: async (url, options = {}) => {
		if (options.method === 'POST' && url.endsWith('/git/commits')) there.branches.set(there.pulls[0].branch, 'hand');
		return fetch(url, options);
	} };
	assert.match((await run(root, pushed)).summary, /holds other commits/);
	assert.equal(there.branches.get(there.pulls[0].branch), 'hand');
});

test('a description saved by the editor of GitHub is followed, one without its table is left', async (t) => {
	const line = `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n`;
	const root = repository(t, { 'a.js': line });
	const there = world(root);
	await run(root, there);
	const [pull] = there.pulls;
	pull.body = pull.body.replaceAll('\n', '\r\n');
	commit(root, 'b.js', line);
	await run(root, there);
	await run(root, there);
	assert.equal(there.trees.length, 2);
	assert.match(pull.body, /`b\.js:1`/);
	pull.body = pull.body.replace(/^\|.*$/gm, '');
	assert.match((await run(root, there)).summary, /its table was taken out/);
	assert.equal(there.trees.length, 2);
});

test('a pull request tells the value before and the next one the publisher has dated', async (t) => {
	const root = repository(t, { 'a.js': `const wage = 12.21; // ${MARK} gb-minimum-wage\n` });
	const there = world(root, { values: { ...VALUES, 'gb-minimum-wage': { ...VALUES['gb-minimum-wage'], previous: { value: '12.21' } } } });
	const result = await run(root, there);
	assert.match(there.pulls[0].body, /is `12\.71` since 2026-04-01; before: `12\.21`; next: `13\.21` from 2027-04-01\./);
	assert.match(result.summary, /2026-04-01; before: 12\.21; next: 13\.21 from 2027-04-01 \|/);
	assert.deepEqual([result.changes[0].before, result.changes[0].next], ['12.21', { value: '13.21', from: '2027-04-01' }]);
});

test('a label GitHub refuses does not stop the pull request, and two writes are a second apart', async (t) => {
	const root = repository(t, { 'a.js': `const smic = 12.31; // ${MARK} fr-smic-hourly-gross\n` });
	const there = world(root, { refuse: (route) => (route.endsWith('/labels') ? 403 : null) });
	const waits = [];
	const result = await watch({ INPUT_ISSUE: 'true', INPUT_PULL_REQUEST: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: root }, { fetch: there.fetch, now: NOW, wait: async (ms) => waits.push(ms) });
	assert.deepEqual([there.pulls.length, result.failed, result.errors], [1, false, []]);
	assert.deepEqual(waits, [1000, 1000, 1000, 1000]);
});

test('an input that is neither true nor false is refused', async (t) => {
	const root = repository(t, { 'a.js': 'const a = 1;\n' });
	const there = world(root);
	for (const [name, input] of [['INPUT_DRY_RUN', 'dry-run'], ['INPUT_PULL_REQUEST', 'pull-request'], ['INPUT_ISSUE', 'issue'], ['INPUT_FAIL_ON_CHANGE', 'fail-on-change']]) await assert.rejects(run(root, there, { [name]: 'yes' }), new RegExp(`${input} must be true or false`));
	assert.deepEqual(there.asked, []);
	assert.equal((await run(root, there, { INPUT_DRY_RUN: 'True' })).summary.startsWith('Dry run'), true);
});
