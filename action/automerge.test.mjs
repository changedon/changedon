// The four conditions of the merge, on a repository, answers of changedon.com and a GitHub written by hand.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checksOf, checksRefusal, gapOf, gapRefusal, memoryOf, readingsOf, withSection } from './automerge.mjs';
import { isReadAtPublisher } from '../client/src/check/publishers.mjs';
import { watch } from './watch.mjs';

const MARK = 'changedon:';
const LINE = `const SMIC = 12.31; // ${MARK} fr-smic-hourly-gross\n`;
const SMIC = { value: '12.51', since: '2026-12-01', previous: { value: '12.31' } };
const INSEE = { source: 'fr-insee-smic-horaire-brut', publisher: 'INSEE', origin_url: 'https://bdm.insee.fr/series/1', read_every_days: 1 };
const GREEN = [{ name: 'gate', status: 'COMPLETED', conclusion: 'SUCCESS' }];
const suiteOf = (name, status, conclusion, runs = [], createdAt = '2026-12-28T10:00:00Z', event = 'pull_request') => ({ createdAt, status, conclusion, workflowRun: name && { event, workflow: { databaseId: name, name } }, checkRuns: { totalCount: runs.length, nodes: runs } });
/** The checks of a workflow, next to the empty suite an installed app leaves. */
const suitesOf = (runs) => [suiteOf('ci', 'COMPLETED', 'SUCCESS', runs), suiteOf(null, 'QUEUED', null)];
const blob = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
const day = (n) => new Date(Date.UTC(2026, 11, n, 10));

/** One repository with one marked value; `there` is changed between two runs, and every write to GitHub is kept. */
function world(t, { line = LINE, value = SMIC, origin = INSEE, checks = GREEN, statuses = [], suites = suitesOf(checks), required = [], squash = true, review = null, state = 'CLEAN' } = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'automerge-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
	fs.writeFileSync(path.join(root, 'pay.js'), line);
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x', '--no-verify');
	const there = { value, origin, statuses, suites, required, squash, review, state, every: 1, lastRead: '2026-12-28', pulls: [], trees: [], commits: new Map(), refs: new Map(), merges: [], extra: 0 };
	const pullOf = (number) => there.pulls[number - 1];
	const dates = new Map();
	const filesOf = (p) => there.trees[there.commits.get(there.refs.get(p.branch))?.tree] ?? [];
	const shown = (p) => ({ ...p, head: { sha: there.refs.get(p.branch) }, mergeable_state: there.state.toLowerCase(), changed_files: filesOf(p).length });
	const graphql = ({ query, variables }) => {
		if (query.includes('markPullRequestReady')) {
			there.pulls.at(-1).draft = false;
			there.pulls.at(-1).ready = there.now.toISOString();
			return {};
		}
		const p = pullOf(variables.number);
		const sha = there.refs.get(p.branch);
		const commit = { oid: sha, committedDate: dates.get(sha), checkSuites: { totalCount: there.suites.length, nodes: there.suites }, status: there.statuses.length ? { contexts: there.statuses } : null };
		return { repository: { squashMergeAllowed: there.squash, mergeCommitAllowed: false, pullRequest: { headRefOid: sha, isDraft: p.draft, mergeStateStatus: there.state, reviewDecision: there.review, timelineItems: { nodes: p.ready ? [{ createdAt: p.ready }] : [] }, commits: { totalCount: 1 + there.extra, nodes: [{ commit }] } } } };
	};
	const github = (method, route, sent, query) => {
		const number = Number(/\/pulls\/(\d+)/.exec(route)?.[1]);
		if (route === '/graphql') return { data: graphql(sent) };
		if (route === '' || route === '/') return { default_branch: 'main' };
		if (route === '/branches/main') return { protection: { required_status_checks: { contexts: there.required } } };
		if (route === '/rules/branches/main') return [];
		if (route === '/git/ref/heads/main') return { object: { sha: git('rev-parse', 'HEAD') } };
		if (route.startsWith('/git/ref/heads/')) return { object: { sha: there.refs.get(route.slice(15)) } };
		if (route.startsWith('/git/matching-refs/')) return [...there.refs.keys()].map((b) => ({ ref: `refs/heads/${b}` }));
		if (route === '/git/trees') return { sha: there.trees.push(sent.tree) - 1 };
		if (route === '/git/commits') return dates.set(`c${there.commits.size}`, there.now.toISOString()) && there.commits.set(`c${there.commits.size}`, sent) && { sha: `c${there.commits.size - 1}` };
		if (route.startsWith('/git/commits/')) return there.commits.get(route.split('/').at(-1)) ?? { message: 'fix: by hand' };
		if (route === '/git/refs') return there.refs.set(sent.ref.slice(11), sent.sha) && {};
		if (route.startsWith('/git/refs/heads/')) return (method === 'DELETE' ? there.refs.delete(route.slice(16)) : there.refs.set(route.slice(16), sent.sha)) && {};
		if (route === '/issues') return there.pulls.map((p) => ({ ...p, pull_request: { merged_at: p.merged_at } }));
		if (route.startsWith('/issues/')) return {};
		if (route === '/pulls' && method === 'POST') return there.pulls.push({ number: there.pulls.length + 1, node_id: 'id1', state: 'open', merged_at: null, ...sent, branch: sent.head, base: { ref: sent.base } }) && shown(there.pulls.at(-1));
		if (route === '/pulls') return there.pulls.filter((p) => query.get('head') === `o:${p.branch}` && ['all', p.state].includes(query.get('state'))).map(shown);
		if (route.endsWith('/files')) return filesOf(pullOf(number)).map((f) => ({ filename: f.path, sha: blob(f.content) }));
		if (route.endsWith('/merge')) return there.merges.push(sent) && Object.assign(pullOf(number), { state: 'closed', merged_at: 'now' });
		if (method === 'PATCH') return Object.assign(pullOf(number), sent);
		if (number) return shown(pullOf(number));
		throw new Error(`not expected: ${method} ${route}`);
	};
	const changedon = (url) => {
		if (url.pathname.endsWith('get_source')) return { ...there.origin, last_read: there.lastRead, read_every_days: there.every };
		if (url.pathname.endsWith('list_scheduled_changes')) return { scheduled: [], sources_read: [], next_offset: null };
		if (url.pathname.endsWith('get_source_rows')) return { readable: true, state: 'single_source', columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null };
		const reference = url.searchParams.get('reference');
		if (!reference) return { references: [{ reference: 'fr-smic-hourly-gross' }] };
		return { reference, name: 'Minimum wage', publisher: 'INSEE', source: there.origin.source, unit: 'EUR per hour', readable: true, state: 'single_source', cite: { url: 'https://changedon.com/smic/' }, proof: { page: 'https://changedon.com/proof/v/' }, ...there.value };
	};
	const fetch = async (address, { method = 'GET', body } = {}) => {
		const url = new URL(address);
		const value = url.hostname === 'changedon.com' ? { result: changedon(url) } : github(method, url.pathname.replace('/repos/o/r', ''), body ? JSON.parse(body) : null, url.searchParams);
		return { ok: true, status: 200, json: async () => value };
	};
	const run = (n, vars = {}, hours = 0) => {
		there.now = new Date(day(n).getTime() + hours * 3_600_000);
		if (!there.isStale) there.lastRead = day(n).toISOString().slice(0, 10);
		return watch({ INPUT_ISSUE: 'true', INPUT_PULL_REQUEST: 'true', INPUT_AUTOMERGE: 'true', INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: root, ...vars }, { fetch, now: there.now, wait: async () => {} });
	};
	const commit = (text) => {
		fs.writeFileSync(path.join(root, 'pay.js'), text);
		git('add', '-A');
		git('commit', '-qm', 'y', '--no-verify');
	};
	return { there, run, commit, reasons: (result) => result.warnings.map((a) => a.reason).join(' / ') };
}

/** Two days of runs: what stands in the way on the second one. */
async function secondDay(t, options, vars) {
	const w = world(t, options);
	await w.run(28, vars);
	const result = await w.run(29, vars);
	return { ...w, result, reason: w.reasons(result) };
}

test('a value read the same two days in a row, near the old one, with green checks, merges with its trace', async (t) => {
	const { there, run, reasons } = world(t);
	const first = await run(28);
	assert.equal(there.merges.length, 0);
	assert.match(reasons(first), /read at the publisher 2 days in a row; first read on 2026-12-28, last on 2026-12-28/);
	assert.match(there.pulls[0].body, /Not merged by itself: the same value must be read/);
	const second = await run(29);
	assert.equal(there.merges.length, 1);
	assert.equal(there.merges[0].sha, 'c0');
	assert.match(there.merges[0].commit_title, /12\.31 to 12\.51, since 2026-12-01 \(#1\)/);
	assert.match(there.merges[0].commit_message, /pay\.js:1: 12\.31 to 12\.51[\s\S]*Read at INSEE on 2026-12-28 and 2026-12-29[\s\S]*Proof: https[\s\S]*Gap: 1\.6 %/);
	assert.match(second.pulls.join(), /merged: #1/);
	assert.match(there.pulls[0].body, /\| `12\.31` \| `12\.51` \|[\s\S]*Merged by itself/);
	assert.equal(there.refs.size, 0);
});

test('without automerge, the pull request stays open and says nothing of a merge', async (t) => {
	const { there, result } = await secondDay(t, {}, { INPUT_AUTOMERGE: '' });
	assert.equal(there.merges.length, 0);
	assert.doesNotMatch(there.pulls[0].body, /merge/i);
	assert.equal(result.warnings.length, 0);
});

test('two runs the same day, or a publisher not read again, count for one reading', async (t) => {
	const { there, run } = world(t);
	await run(28);
	await run(28);
	there.isStale = true;
	await run(29);
	assert.equal(there.merges.length, 0);
});

test('a day missed starts the readings again', async (t) => {
	const { there, run, reasons } = world(t);
	await run(1);
	assert.match(reasons(await run(28)), /first read on 2026-12-28, last on 2026-12-28/);
	assert.equal(there.merges.length, 0);
	await run(29);
	assert.equal(there.merges.length, 1);
	const three = world(t);
	for (const n of [1, 2, 3]) {
		assert.equal(three.there.merges.length, 0);
		await three.run(n, { INPUT_AUTOMERGE_DAYS: '3' });
	}
	assert.equal(three.there.merges.length, 1);
	const from = (last, every, lastRead, announced = false) => readingsOf({ first: '2026-12-01', last }, { lastRead, every }, announced).first;
	assert.equal(from('2026-12-08', 7, '2026-12-15'), '2026-12-01');
	assert.equal(from('2026-12-08', 1, '2026-12-10'), '2026-12-10');
	assert.equal(from('2026-12-08', 1, '2026-12-09', true), null);
});

test('a value announced counts its readings from the day it is in force', async (t) => {
	const { there, run } = world(t, { value: { value: '12.31', since: '2026-01-01', next: { value: '12.51', from: '2026-12-29' } } });
	await run(27);
	await run(28);
	assert.deepEqual([there.pulls[0].draft, memoryOf(there.pulls[0].body).first], [true, null]);
	there.value = { value: '12.51', since: '2026-12-29', previous: { value: '12.31' } };
	await run(29);
	assert.equal(there.merges.length, 0);
	await run(30);
	assert.equal(there.merges.length, 1);
});

test('a value read one day and another the next never merges the first one', async (t) => {
	const { there, run } = world(t);
	await run(28);
	there.value = { value: '12.71', since: '2026-12-01', previous: { value: '12.31' } };
	await run(29);
	assert.equal(there.merges.length, 0);
	assert.deepEqual(there.pulls.map((p) => p.state), ['closed', 'open']);
	await run(30);
	assert.match(there.merges[0].commit_message, /12\.31 to 12\.71/);
});

test('a source read at a relay, at an address not known, or not read lately never merges', async (t) => {
	for (const origin of [{ ...INSEE, publisher: 'endoflife.date', origin_url: 'https://endoflife.date/api' }, { ...INSEE, origin_url: 'https://www.example.org/insee' }, { ...INSEE, publisher: 'constructor' }]) {
		const { there, reason } = await secondDay(t, { origin });
		assert.equal(there.merges.length, 0);
		assert.match(reason, /not known to be read at the publisher itself/);
	}
	assert.equal(isReadAtPublisher({ ...INSEE, origin_url: 'https://bdm.insee.fr.example.org/' }), false);
	assert.equal(isReadAtPublisher({ source: 'bce-inflation-pays', publisher: 'European Central Bank', origin_url: 'https://data-api.ecb.europa.eu/service' }), false);
	assert.equal(isReadAtPublisher(INSEE), true);
});

test('a repository without a check never merges; a red, running or absent one stands in the way', async (t) => {
	const cases = [
		[{ suites: [] }, /a repository without a check never merges by itself/],
		[{ checks: [{ name: 'claude', status: 'COMPLETED', conclusion: 'SKIPPED' }] }, /without a check never merges/],
		[{ checks: [...GREEN, { name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE' }] }, /not green: lint/],
		[{ statuses: [{ context: 'deploy', state: 'ERROR' }] }, /not green: deploy/],
		[{ checks: [...GREEN, { name: 'e2e', status: 'IN_PROGRESS', conclusion: null }] }, /waits for the checks: e2e/],
		[{ suites: [suiteOf('ci', 'IN_PROGRESS', null, GREEN)] }, /waits for the checks: ci/],
		[{ suites: [suiteOf('ci', 'COMPLETED', 'SUCCESS', GREEN), suiteOf('review', 'COMPLETED', 'ACTION_REQUIRED')] }, /until someone approves it.*: review/],
		[{ required: ['gate', 'e2e'] }, /waits for the checks: e2e/],
		[{ review: 'CHANGES_REQUESTED' }, /a review asks for changes/],
		[{ review: 'REVIEW_REQUIRED' }, /waits for a review/],
		[{ state: 'BLOCKED' }, /does not let it merge: blocked/]
	];
	for (const [options, expected] of cases) {
		const { there, reason } = await secondDay(t, options);
		assert.equal(there.merges.length, 0);
		assert.match(reason, expected);
		assert.match(there.pulls[0].body, expected);
	}
	const again = [suiteOf('ci', 'COMPLETED', 'ACTION_REQUIRED'), suiteOf('ci', 'COMPLETED', 'SUCCESS', GREEN, '2026-12-28T12:00:00Z', 'workflow_dispatch'), suiteOf('ci', 'COMPLETED', 'FAILURE', [{ ...GREEN[0], conclusion: 'FAILURE' }], '2026-12-28T11:00:00Z', 'workflow_dispatch')];
	const doubled = [suiteOf('ci', 'COMPLETED', 'FAILURE', [], '2026-12-28T10:00:00Z'), suiteOf('ci', 'COMPLETED', 'SKIPPED', [], '2026-12-28T11:00:00Z'), suiteOf('lint', 'COMPLETED', 'SUCCESS', GREEN)];
	assert.match((await secondDay(t, { suites: doubled })).reason, /not green: ci/, 'a skipped run hides no failure');
	assert.match((await secondDay(t, { state: 'UNSTABLE' })).reason, /does not let it merge: unstable/);
	const started = await secondDay(t, { suites: again, state: 'UNSTABLE' });
	assert.equal(started.there.merges.length, 1, 'a workflow started by hand counts, by its last run');
	const held = suiteOf('ci', 'COMPLETED', 'ACTION_REQUIRED');
	const lint = suiteOf('lint', 'COMPLETED', 'SUCCESS', GREEN);
	const skipped = suiteOf('ci', 'COMPLETED', 'SKIPPED', [{ ...GREEN[0], name: 'e2e', conclusion: 'SKIPPED' }], '2026-12-28T11:00:00Z', 'workflow_dispatch');
	assert.match((await secondDay(t, { suites: [held, lint, skipped], state: 'UNSTABLE' })).reason, /until someone approves it.*: ci/, 'a skipped run is no run');
	const red = suiteOf('ci', 'COMPLETED', 'FAILURE', [{ ...GREEN[0], name: 'e2e', conclusion: 'FAILURE' }], '2026-12-28T11:00:00Z', 'workflow_dispatch');
	const partial = suiteOf('ci', 'COMPLETED', 'SUCCESS', GREEN, '2026-12-28T12:00:00Z', 'workflow_dispatch');
	assert.match((await secondDay(t, { suites: [held, red, partial], state: 'UNSTABLE' })).reason, /not green: e2e/, 'a later run hides only the checks it ran again');
});

test('a pull request written less than an hour ago never merges, even on the first reading', async (t) => {
	const { there, run } = world(t);
	const vars = { INPUT_AUTOMERGE_DAYS: '1' };
	await run(28, vars);
	await run(28, vars, 0.5);
	assert.equal(there.merges.length, 0);
	await run(28, vars, 1.5);
	assert.equal(there.merges.length, 1);
});

test('a merge undone by someone is proposed again and never merged again', async (t) => {
	const { there, run, commit, reasons } = world(t);
	await run(27);
	await run(28);
	assert.equal(there.merges.length, 1);
	commit(`${LINE}// put back by hand\n`);
	for (const n of [29, 30, 31]) assert.match(reasons(await run(n)), /#1 already merged this change and the old value is back/);
	assert.equal(there.merges.length, 1);
	assert.equal(there.pulls[1].state, 'open');
	assert.match(there.pulls[1].body, /Not merged by itself: #1 already merged this change/);
});

test('the day a draft ends, the checks get an hour to start', async (t) => {
	const vars = { INPUT_AUTOMERGE_DAYS: '1' };
	const { there, run, reasons } = world(t, { value: { value: '12.31', since: '2026-01-01', next: { value: '12.51', from: '2026-12-29' } } });
	await run(28, vars);
	there.value = { value: '12.51', since: '2026-12-29', previous: { value: '12.31' } };
	assert.match(reasons(await run(29, vars)), /left its draft, less than an hour ago/);
	assert.equal(there.merges.length, 0);
	await run(29, vars, 2);
	assert.equal(there.merges.length, 1);
});

test('a reading at a relay does not count when the source moves to its publisher', async (t) => {
	const { there, run } = world(t, { origin: { ...INSEE, origin_url: 'https://www.example.org/insee' } });
	await run(27);
	there.origin = INSEE;
	await run(28);
	assert.equal(there.merges.length, 0);
	await run(29);
	assert.equal(there.merges.length, 1);
});

test('a repository that only rebases merges, and the pull request keeps the trace', async (t) => {
	const { there } = await secondDay(t, { squash: false });
	assert.deepEqual(there.merges, [{ sha: 'c0', merge_method: 'rebase' }]);
	assert.match(there.pulls[0].body, /Merged by itself, `pay\.js:1` `12\.31` to `12\.51`: read at the publisher on 2026-12-28 and 2026-12-29/);
});

test('a gap over the ceiling never merges, and the ceiling is an input', async (t) => {
	const value = { value: '15.01', since: '2026-12-01', previous: { value: '12.31' } };
	const { there, reason } = await secondDay(t, { value });
	assert.equal(there.merges.length, 0);
	assert.match(reason, /gap with the old value is 21\.9 %, over the 20 % allowed/);
	const wider = await secondDay(t, { value }, { INPUT_AUTOMERGE_MAX_GAP: '25' });
	assert.equal(wider.there.merges.length, 1);
});

test('the gap is the widest of the places; a day alone, a value announced or a list that shrinks stays to read', () => {
	const place = (was, more = {}) => ({ edit: { was, ...more } });
	assert.equal(gapOf({ new: '12', places: [place('10'), place('11')] }), 0.2);
	assert.equal(gapRefusal({ new: '12', places: [place('10')] }, 20), null);
	assert.match(gapRefusal({ new: '1', places: [place('0')] }, 100), /from zero/);
	assert.match(gapRefusal({ new: '2026-12-01', places: [{ isSince: true, edit: {} }] }, 20), /only a day changes/);
	assert.match(gapRefusal({ new: '2027-01-14', places: [place(undefined)] }, 20), /only a day changes/);
	assert.match(gapRefusal({ announced: true, from: '2027-04-01', new: '11', places: [place('10')] }, 20), /not in force yet/);
	const list = (lost) => gapRefusal({ new: '1 removed', version: 'x', places: [{ edit: { gap: 0, lost } }] }, 20);
	assert.equal(list(0.25), null);
	assert.match(list(0.3), /loses 30 % of its lines/);
	assert.match(gapRefusal({ new: '1 changed', version: 'x', places: [{ edit: { gap: 0.3, lost: 0 } }] }, 20), /30 %/);
});

test('a commit added by someone keeps the pull request to read', async (t) => {
	const { there, run, reasons } = world(t);
	await run(28);
	there.commits.set('hand', { message: 'chore: set fr-smic-hourly-gross to 12.51' });
	there.refs.set(there.pulls[0].branch, 'hand');
	assert.match(reasons(await run(29)), /holds something else/);
	assert.equal(there.refs.get(there.pulls[0].branch), 'hand');
	assert.match(there.pulls[0].body, /Not merged by itself: it holds something else/);
	there.refs.set(there.pulls[0].branch, 'c0');
	there.extra = 1;
	await run(30);
	assert.match(reasons(await run(31)), /holds something else/);
	assert.equal(there.merges.length, 0);
});

test('a branch left behind, or whose file moved, is written again and keeps the days read', async (t) => {
	const { there, run, commit } = world(t);
	await run(28);
	commit(`const HOURS = 35;\n${LINE}`);
	there.pulls[0].body = `HOLD for HR\n${there.pulls[0].body}`;
	await run(29);
	assert.equal(there.merges.length, 0);
	assert.deepEqual(memoryOf(there.pulls[0].body), { first: '2026-12-28', last: '2026-12-29', commit: 'c1' });
	assert.match(there.trees.at(-1)[0].content, /HOURS = 35;\nconst SMIC = 12\.51/);
	there.state = 'BEHIND';
	await run(30);
	assert.equal(there.refs.get(there.pulls[0].branch), 'c2');
	there.state = 'CLEAN';
	await run(31);
	assert.equal(there.merges[0].sha, 'c2');
	assert.match(there.pulls[0].body, /^HOLD for HR/);
	assert.match(there.pulls[0].body, /Merged by itself, `pay\.js:2` `12\.31` to `12\.51`/);
});

test('a draft made by someone, another target or a commit that borrows the message stops the merge', async (t) => {
	const { there, run, reasons } = world(t);
	await run(28);
	there.pulls[0].draft = true;
	assert.match(reasons(await run(29)), /it is a draft/);
	assert.equal(there.pulls[0].draft, true);
	Object.assign(there.pulls[0], { draft: false, base: { ref: 'release' } });
	assert.match(reasons(await run(30)), /targets release, not main/);
	there.commits.set('hand', { message: 'chore: update tests' });
	there.refs.set(there.pulls[0].branch, 'hand');
	there.value = { value: '12.71', since: '2026-12-01', previous: { value: '12.31' } };
	await run(31);
	assert.equal(there.pulls[0].state, 'open');
	assert.equal(there.refs.get(there.pulls[0].branch), 'hand');
	assert.equal(there.merges.length, 0);
});

test('a pull request opened before automerge is taken up only when it holds what would be written', async (t) => {
	const { there, run } = world(t);
	await run(27, { INPUT_AUTOMERGE: 'false' });
	await run(28);
	await run(29);
	assert.equal(there.merges.length, 1);
	const moved = world(t);
	await moved.run(27, { INPUT_AUTOMERGE: 'false' });
	moved.commit(`const HOURS = 35;\n${LINE}`);
	assert.match(moved.reasons(await moved.run(28)), /holds something else/);
	assert.equal(moved.there.merges.length, 0);
});

test('an issue never merges: a name to replace opens no pull request', async (t) => {
	const { there, run } = world(t, { line: 'const model = "gpt-4-turbo";\n' });
	await run(28);
	await run(29);
	assert.equal(there.pulls.length + there.merges.length, 0);
});

test('the inputs of the merge are checked', async (t) => {
	const { run } = world(t);
	await assert.rejects(run(28, { INPUT_PULL_REQUEST: 'false' }), /needs "pull-request: true"/);
	await assert.rejects(run(28, { INPUT_AUTOMERGE_DAYS: '0' }), /automerge-days must be a whole number from 1 to 30/);
	await assert.rejects(run(28, { INPUT_AUTOMERGE_MAX_GAP: 'wide' }), /automerge-max-gap/);
});

test('the section of the merge replaces the one before and keeps the words around it', () => {
	const memory = { first: '2026-12-28', last: '2026-12-28', commit: 'c0' };
	const once = `${withSection('table', 'a', memory)}\n\nmine`;
	assert.equal(withSection(once, 'b', { ...memory, commit: 'c1' }), `${withSection('table', 'b', { ...memory, commit: 'c1' })}\n\nmine`);
});

test('checks are sorted by what they say, and a required one that is skipped does not block', () => {
	const checks = checksOf(suitesOf([...GREEN, { name: 'y', status: 'COMPLETED', conclusion: 'TIMED_OUT' }, { name: 'z', status: 'COMPLETED', conclusion: 'SKIPPED' }]), [{ context: 'x', state: 'PENDING' }]);
	assert.deepEqual(checks, { green: ['gate'], silent: ['z'], running: ['x'], failed: ['y'], held: [], hasHeld: false });
	assert.equal(checksRefusal({ checks: { ...checks, running: [], failed: [] }, required: ['gate', 'z'], state: 'CLEAN', review: null }), null);
});
