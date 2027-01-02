// Answers of changedon.com and a GitHub written by hand: nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { REVIEW_WITHIN, reviewMark } from './reviews.mjs';
import { watch } from './watch.mjs';

const NOW = new Date('2027-01-10T10:00:00Z');
const LIVRET = { unit: 'percent per year', value: '1.7', since: '2026-08-01', previous: { value: '1.5' }, review: { name: 'Next half-yearly review', from: '2027-02-01' } };
const RIGHT = 'export const LIVRET_A_RATE = 1.7; // changedon: fr-livret-a-rate\n';

/** changedon.com and one GitHub repository; `issues` is the state of the repository, `asked` every address called. */
function world({ values = { 'fr-livret-a-rate': LIVRET }, issues = [] } = {}) {
	const asked = [];
	const answer = (value, status = 200) => ({ ok: status < 300, status, json: async () => value, text: async () => String(value) });
	const changedon = (url) => {
		if (url.pathname.endsWith('list_scheduled_changes')) return answer({ result: { scheduled: [], sources_read: [], sources_not_read: [], next_offset: null } });
		if (url.pathname.endsWith('get_source_rows')) return answer({ result: { readable: true, columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null } });
		const reference = url.searchParams.get('reference');
		if (!reference) return answer({ result: { reference: null, references: Object.keys(values).map((r) => ({ reference: r })) } });
		return answer({ result: { reference, name: `Name of ${reference}`, publisher: 'Publisher', readable: true, state: 'single_source', cite: { url: `https://changedon.com/${reference}/` }, proof: { page: 'https://changedon.com/proof/v/' }, ...values[reference] } });
	};
	const github = (url, { method = 'GET', body } = {}) => {
		if (url.pathname === '/repos/o/r/issues' && method === 'GET') return answer(issues);
		if (url.pathname === '/repos/o/r/issues' && method === 'POST') return answer(issues[issues.push({ number: issues.length + 1, state: 'open', ...JSON.parse(body) }) - 1]);
		throw new Error(`not expected: ${method} ${url.pathname}`);
	};
	const fetch = async (address, options = {}) => {
		const url = new URL(address);
		asked.push(url);
		return url.hostname === 'changedon.com' ? changedon(url) : github(url, options);
	};
	return { fetch, issues, asked };
}

function repository(t, text) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	fs.writeFileSync(path.join(root, 'livret.js'), text);
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root });
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x', '--no-verify');
	return root;
}

const run = (t, there, { text = RIGHT, now = NOW, ...vars } = {}) => watch({ INPUT_ISSUE: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: repository(t, text), ...vars }, { fetch: there.fetch, now, wait: async () => {} });

test('a next value due on a day and not published yet opens one dated issue, and nothing else', async (t) => {
	const there = world();
	const result = await run(t, there, { INPUT_PULL_REQUEST: 'true' });
	assert.deepEqual(result.opened, ['opened: Name of fr-livret-a-rate: Next half-yearly review, 2027-02-01']);
	const [issue] = there.issues;
	assert.deepEqual(issue.labels, ['changedon']);
	assert.match(issue.body, /\*\*Name of fr-livret-a-rate\*\* \(Publisher\) is `1\.7` today\. Next half-yearly review: 2027-02-01\. No value is published for it yet\./);
	assert.match(issue.body, /\| `livret\.js:1` \| `1\.7` \|/);
	assert.match(issue.body, /Proof of the version read: https:\/\/changedon\.com\/proof\/v\//);
	assert.ok(issue.body.includes(reviewMark({ fact: 'fr-livret-a-rate', from: '2027-02-01' })));
	assert.equal(result.changed, false);
	assert.deepEqual(result.changes, []);
	assert.deepEqual(result.pulls, []);
	assert.equal(result.failed, false);
	assert.match(result.summary, /Marked and up to date: 1\./);
	assert.match(result.summary, /Due: Name of fr-livret-a-rate: 1\.7 today; Next half-yearly review: 2027-02-01, no value published for it yet \(livret\.js:1\)/);
	assert.ok(there.asked.every((url) => !url.pathname.includes('/pulls') && !url.pathname.includes('/git/')));
});

test('the same day is told once: an issue open or closed is not opened again, another day is', async (t) => {
	const told = { number: 1, state: 'closed', title: 'x', body: `kept\n${reviewMark({ fact: 'fr-livret-a-rate', from: '2027-02-01' })}` };
	const there = world({ issues: [told] });
	assert.deepEqual((await run(t, there)).opened, []);
	assert.equal(there.issues.length, 1);
	const other = world({ issues: [{ ...told, body: reviewMark({ fact: 'fr-livret-a-rate', from: '2026-08-01' }) }] });
	assert.equal((await run(t, other)).opened.length, 1);
});

test(`a day more than ${REVIEW_WITHIN} days ahead opens nothing yet, and the day before the bound does`, async (t) => {
	const far = world();
	const early = await run(t, far, { now: new Date('2027-01-01T10:00:00Z') });
	assert.deepEqual(early.opened, []);
	assert.doesNotMatch(early.summary, /Due:/);
	const near = world();
	assert.equal((await run(t, near, { now: new Date('2027-01-02T10:00:00Z') })).opened.length, 1);
});

test('a day that is today or past is not a day to come: nothing is opened', async (t) => {
	const there = world();
	assert.deepEqual((await run(t, there, { now: new Date('2027-02-01T10:00:00Z') })).opened, []);
});

test('a next value already published is the correction of the action, never a dated issue', async (t) => {
	const there = world({ values: { 'fr-livret-a-rate': { ...LIVRET, next: { value: '1.5', from: '2027-02-01' } } } });
	const result = await run(t, there);
	assert.equal(there.issues.length, 0);
	assert.equal(result.changes.length, 1);
	assert.equal(result.changes[0].announced, true);
	assert.doesNotMatch(result.summary, /Due:/);
});

test('a mark that does not hold the value in force gets its correction first, no dated issue', async (t) => {
	const there = world();
	const result = await run(t, there, { text: RIGHT.replace('1.7', '1.5') });
	assert.equal(there.issues.length, 0);
	assert.equal(result.changes.length, 1);
	assert.doesNotMatch(result.summary, /Due:/);
});

test('a dry run or "issue: false" says the day in the summary and opens nothing', async (t) => {
	for (const vars of [{ INPUT_DRY_RUN: 'true' }, { INPUT_ISSUE: 'false' }]) {
		const there = world();
		const result = await run(t, there, vars);
		assert.equal(there.issues.length, 0);
		assert.deepEqual(result.opened, []);
		assert.match(result.summary, /Due: Name of fr-livret-a-rate/);
	}
});

test('a token that cannot open the issue is told, and the job fails', async (t) => {
	const there = world();
	const refused = async (address, options = {}) => (new URL(address).hostname === 'api.github.com' ? { ok: false, status: 403, json: async () => ({}) } : there.fetch(address, options));
	const result = await run(t, { ...there, fetch: refused });
	assert.equal(result.failed, true);
	assert.match(result.summary, /Not done: GitHub answered 403/);
});

test('a review without a name is a "Next review", and its words stay plain text in the issue', async (t) => {
	const bare = world({ values: { 'fr-livret-a-rate': { ...LIVRET, review: { from: '2027-02-01' } } } });
	assert.deepEqual((await run(t, bare)).opened, ['opened: Name of fr-livret-a-rate: Next review, 2027-02-01']);
	const odd = world({ values: { 'fr-livret-a-rate': { ...LIVRET, review: { name: 'Next [x](y)\n| <!-- z -->', from: '2027-02-01' } } } });
	await run(t, odd);
	assert.match(odd.issues[0].title, /: Next x \(y\) !-- z --, 2027-02-01$/);
	assert.doesNotMatch(odd.issues[0].body.split('\n')[0], /[<>|[\]]/);
});

test('"attribution: false" removes the last line of the issue', async (t) => {
	const signed = world();
	await run(t, signed, { INPUT_ATTRIBUTION: 'true' });
	assert.match(signed.issues[0].body, /Opened by \[ChangedOn public facts\]/);
	const bare = world();
	await run(t, bare, { INPUT_ATTRIBUTION: 'false' });
	assert.doesNotMatch(bare.issues[0].body, /Opened by/);
});
