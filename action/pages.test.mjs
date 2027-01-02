// Pages, answers of changedon.com and a GitHub written by hand: nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { attributeMarks } from '../client/src/check/attributes.mjs';
import { pagesOf } from '../client/src/check/pages.mjs';
import { pageMark } from './pages.mjs';
import { watch } from './watch.mjs';

const NOW = new Date('2026-12-28T10:00:00Z');
const PAGE = 'https://site.example/smic';
const VALUES = {
	'fr-smic-hourly-gross': { unit: 'EUR per hour', value: '12.51', since: '2026-12-01', previous: { value: '12.31' } },
	'ecb-deposit-facility-rate': { unit: 'percent per year', value: '2.75', since: '2026-12-23', previous: { value: '2.5' } },
	'gb-minimum-wage': { unit: 'GBP per hour', value: '12.71', since: '2026-04-01', previous: null, next: { value: '13.21', from: '2027-04-01' } }
};
const OUTDATED = '<html><body><p>Le SMIC horaire brut est de <strong data-changedon="fr-smic-hourly-gross">12,31&nbsp;€</strong>.</p></body></html>';
const RIGHT = OUTDATED.replace('12,31', '12,51');

/** changedon.com, one GitHub repository and the pages online; `issues` is the state of the repository, `asked` every address called. */
function world({ pages = { [PAGE]: OUTDATED }, issues = [], refused = () => 0 } = {}) {
	const asked = [];
	const answer = (value, status = 200) => ({ ok: status < 300, status, json: async () => value, text: async () => String(value) });
	const changedon = (url) => {
		const status = refused(url);
		if (status) return answer({ error: 'Too many requests, try again in 600 seconds' }, status);
		if (url.pathname.endsWith('list_scheduled_changes')) return answer({ result: { scheduled: [], sources_read: [], sources_not_read: [], next_offset: null } });
		if (url.pathname.endsWith('get_source_rows')) return answer({ result: { readable: true, columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null } });
		const reference = url.searchParams.get('reference');
		if (!reference) return answer({ result: { reference: null, references: Object.keys(VALUES).map((r) => ({ reference: r })) } });
		return answer({ result: { reference, name: `Name of ${reference}`, publisher: 'Publisher', readable: true, state: 'single_source', cite: { url: `https://changedon.com/${reference}/` }, proof: { page: 'https://changedon.com/proof/v/' }, ...VALUES[reference] } });
	};
	const github = (url, { method = 'GET', body } = {}) => {
		if (url.pathname === '/repos/o/r/issues' && method === 'GET') return answer(issues);
		if (url.pathname === '/repos/o/r/issues' && method === 'POST') return answer(issues[issues.push({ number: issues.length + 1, state: 'open', ...JSON.parse(body) }) - 1]);
		throw new Error(`not expected: ${method} ${url.pathname}`);
	};
	const fetch = async (address, options = {}) => {
		const url = new URL(address);
		asked.push(url);
		if (url.hostname === 'changedon.com') return changedon(url);
		if (url.hostname === 'api.github.com') return github(url, options);
		return url.href in pages ? answer(pages[url.href]) : answer('gone', 404);
	};
	return { fetch, issues, asked };
}

function repository(t) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'changedon-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	fs.writeFileSync(path.join(root, 'README.md'), 'A site.\n');
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root });
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x', '--no-verify');
	return root;
}

const run = (t, there, vars = {}) => watch({ INPUT_ISSUE: 'true', INPUT_TOKEN: 't', INPUT_URL: PAGE, GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: repository(t), ...vars }, { fetch: there.fetch, now: NOW, wait: async () => {} });

test('a wrong number in a page online opens one issue, with the address, the old, the new, the day and the proof', async (t) => {
	const there = world();
	const result = await run(t, there);
	assert.equal(result.changed, true);
	assert.deepEqual(result.opened, ['opened: Name of fr-smic-hourly-gross: 12,31 to 12,51, since 2026-12-01']);
	const [issue] = there.issues;
	assert.deepEqual(issue.labels, ['changedon']);
	assert.match(issue.body, /\*\*Name of fr-smic-hourly-gross\*\* \(Publisher\) is `12\.51` since 2026-12-01; before: `12\.31`\./);
	assert.match(issue.body, /\| \[https:\/\/site\.example\/smic\]\(https:\/\/site\.example\/smic\), line 1 \| `12,31` \| `12,51` \|/);
	assert.match(issue.body, /Proof of the version read: https:\/\/changedon\.com\/proof\/v\//);
	assert.match(issue.body, /this issue names no file/);
	assert.ok(issue.body.includes(pageMark({ fact: 'fr-smic-hourly-gross', new: '12.51' })));
	const [finding] = result.changes;
	assert.equal(finding.gesture, 'issue');
	assert.deepEqual(finding.places, [{ path: PAGE, line: 1, old: '12,31', new: '12,51' }]);
	assert.match(result.summary, /\| issue \|/);
	assert.equal(result.failed, false);
});

test('a page never opens a pull request, even when pull requests are on', async (t) => {
	const there = world();
	const result = await run(t, there, { INPUT_PULL_REQUEST: 'true' });
	assert.equal(there.issues.length, 1);
	assert.deepEqual(result.pulls, []);
	assert.ok(there.asked.every((url) => !url.pathname.includes('/pulls') && !url.pathname.includes('/git/')));
});

test('the same value is told once: an issue open or closed is not opened again, another value is', async (t) => {
	const told = { number: 1, state: 'closed', title: 'x', body: `kept\n${pageMark({ fact: 'fr-smic-hourly-gross', new: '12.51' })}` };
	const there = world({ issues: [told] });
	assert.deepEqual((await run(t, there)).opened, []);
	assert.equal(there.issues.length, 1);
	const other = world({ issues: [{ ...told, body: pageMark({ fact: 'fr-smic-hourly-gross', new: '12.31' }) }] });
	assert.equal((await run(t, other)).opened.length, 1);
});

test('a page that holds the value in force says so and opens nothing', async (t) => {
	const there = world({ pages: { [PAGE]: RIGHT } });
	const result = await run(t, there);
	assert.equal(result.changed, false);
	assert.match(result.summary, /Marked and up to date: 1\./);
	assert.equal(there.issues.length, 0);
});

test('a comment on the line before marks the value, as in a file', async (t) => {
	const page = '<table>\n<!-- changedon: ecb-deposit-facility-rate -->\n<tr><td>2,50 %</td></tr>\n</table>';
	const there = world({ pages: { [PAGE]: page } });
	const result = await run(t, there);
	assert.deepEqual(result.changes[0].places, [{ path: PAGE, line: 3, old: '2,50', new: '2,75' }]);
	assert.equal(there.issues.length, 1);
});

test('a value announced for later is told ahead, with its day', async (t) => {
	const there = world({ pages: { [PAGE]: '<p>Minimum wage: <span data-changedon="gb-minimum-wage">£12.71</span> per hour</p>' } });
	const result = await run(t, there);
	assert.equal(result.changes[0].announced, true);
	assert.match(there.issues[0].title, /12\.71 to 13\.21, in force from 2027-04-01/);
});

test('dry-run and "issue: false" show the finding and open nothing', async (t) => {
	for (const vars of [{ INPUT_DRY_RUN: 'true' }, { INPUT_ISSUE: 'false' }]) {
		const there = world();
		const result = await run(t, there, vars);
		assert.equal(result.changes.length, 1);
		assert.equal(there.issues.length, 0);
	}
});

test('a page that does not answer is "not read": neither a finding nor a failure, unless fail-on-error', async (t) => {
	const there = world({ pages: {} });
	const result = await run(t, there);
	assert.equal(result.changed, false);
	assert.deepEqual(result.unread, [`${PAGE} not read: HTTP 404`]);
	assert.equal(result.failed, false);
	assert.doesNotMatch(result.summary, /Nothing to tell/);
	assert.equal((await run(t, world({ pages: {} }), { INPUT_FAIL_ON_ERROR: 'true' })).failed, true);
});

test('changedon.com refusing the call is "not verified": no issue, no "up to date", no failure', async (t) => {
	const there = world({ refused: (url) => (url.searchParams.get('reference') ? 429 : 0) });
	const result = await run(t, there);
	assert.equal(result.changed, false);
	assert.equal(there.issues.length, 0);
	assert.ok(result.unread.includes('1 marked value of the pages not verified today: changedon.com did not answer'));
	assert.doesNotMatch(result.summary, /up to date|Nothing to tell/);
	assert.equal(result.failed, false);
});

test('a page without a mark is said, it is not read as right', async (t) => {
	const result = await run(t, world({ pages: { [PAGE]: '<p>12,31</p>' } }));
	assert.match(result.unread[0], /no mark in the page/);
	assert.doesNotMatch(result.summary, /up to date/);
});

test('a mark that points to no single value is left aside with its reason', async (t) => {
	const page = '<p data-changedon="fr-smic-hourly-gross">12,31 € en 2026, 11,88 € en 2025</p><img data-changedon="fr-smic-hourly-gross" src="a.png">';
	const result = await run(t, world({ pages: { [PAGE]: page } }));
	assert.equal(result.changed, false);
	assert.deepEqual(result.warnings.map((a) => a.reason).sort(), ['several numbers on the marked line: put the value on its own line', 'the marked element holds no text']);
});

test('the attribute marks the text of its element only, whatever the page holds on the same line', () => {
	const page = '<div><b>99</b><span class="v" data-changedon=\'fr-smic-hourly-gross\'><i>12,31</i> <small>€</small></span><b>42</b></div><script>x = "<i data-changedon=\\"a-b\\">1</i>"; y = \'<i data-changedon="c-d">2</i>\'</script><!-- <i data-changedon="e-f">3</i> -->';
	const marks = attributeMarks(page);
	assert.deepEqual(marks.map((m) => m.reference), ['fr-smic-hourly-gross']);
	assert.deepEqual(marks[0].pieces.map((p) => page.slice(p.start, p.end)), ['12,31', '€']);
	assert.equal(attributeMarks('<div data-changedon="a-b"><div>1</div> 2</div>')[0].pieces.length, 2);
	assert.equal(attributeMarks('<span data-changedon="a-b">1')[0].reason, 'the marked element is not closed');
});

test('url takes public https pages only, ten at most, and no source beside', async () => {
	assert.deepEqual(pagesOf('https://a.example/x#top, https://a.example/x\nhttps://b.example/'), ['https://a.example/x', 'https://b.example/']);
	assert.deepEqual(pagesOf(''), []);
	for (const address of ['http://a.example/', 'file:///etc/passwd', 'a.example', 'https://u:p@a.example/']) assert.throws(() => pagesOf(address), /url must be the https address/);
	assert.throws(() => pagesOf(Array.from({ length: 11 }, (_, i) => `https://a.example/${i}`).join(',')), /10 at most/);
	await assert.rejects(watch({ INPUT_URL: PAGE, INPUT_SOURCE: 'amf-psan' }, {}), /without a source/);
});
