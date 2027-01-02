// One pull request for the values of one publisher and one day, on a repository, answers of changedon.com and a GitHub written by hand.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { groupOf, valuesIn } from './group.mjs';
import { watch } from './watch.mjs';

const MARK = 'changedon:';
const DILA = { publisher: 'Service Public (DILA)', origin_url: 'https://www.service-public.gouv.fr/x' };
const SINCE = '2026-12-01';
const VALUES = {
	'fr-livret-a-rate': { value: '1.7', since: SINCE, previous: { value: '1.5' } },
	'fr-ldds-rate': { value: '1.7', since: SINCE, previous: { value: '1.5' } },
	'fr-lep-rate': { value: '2.7', since: SINCE, previous: { value: '2.5' } },
	'fr-cel-rate': { value: '1.25', since: SINCE, previous: { value: '1.15' } },
	'fr-other-day': { value: '3.1', since: '2026-11-01', previous: { value: '3.05' } },
	'fr-no-day': { value: '5.1', since: SINCE, since_is_minimum: true, previous: { value: '5.05' } },
	'fr-other-publisher': { value: '7.1', since: SINCE, previous: { value: '7.05' }, publisher: 'INSEE' }
};
const BRANCH = groupOf({ publisher: DILA.publisher, from: SINCE });
const lineOf = (reference, value, name = reference.replaceAll('-', '_').replace(/_(?:day|publisher)$/, '_rate')) => `export const ${name} = ${value}; // ${MARK} ${reference}\n`;
const A = lineOf('fr-livret-a-rate', '1.5');
const B = lineOf('fr-ldds-rate', '1.5');
const C = lineOf('fr-lep-rate', '2.5');
const D = lineOf('fr-cel-rate', '1.15');
const GREEN = [{ name: 'gate', status: 'COMPLETED', conclusion: 'SUCCESS' }];
const blob = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
const day = (n) => new Date(Date.UTC(2026, 11, n, 10));
const RATES = 'src/rates.js';

/** One repository; `there` is changed between two runs, and every write to GitHub is kept. */
function world(t, text, { automerge = false } = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-'));
	t.after(() => fs.rmSync(root, { recursive: true }));
	const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
	const write = (file, content) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), content);
		git('add', '-A');
		git('commit', '-qm', 'x', '--no-verify');
	};
	git('init', '-q');
	write(RATES, text);
	const there = { values: structuredClone(VALUES), unread: new Set(), refuse: () => null, onCommit: () => {}, onCall: () => {}, checks: GREEN, state: 'clean', pulls: [], trees: [], commits: new Map(), refs: new Map(), merges: [], comments: [], writes: [] };
	const filesOf = (p) => there.trees[there.commits.get(there.refs.get(p.branch) ?? p.last)?.tree] ?? [];
	const shown = (p) => ({ ...p, head: { ref: p.branch, repo: { full_name: p.from ?? 'o/r' }, sha: there.refs.get(p.branch) ?? p.last }, mergeable_state: there.state, changed_files: filesOf(p).length });
	const graphql = ({ query, variables }) => {
		if (query.includes('markPullRequestReady')) {
			Object.assign(there.pulls.find((p) => p.node_id === variables.id), { draft: false, ready: there.now.toISOString() });
			return {};
		}
		const p = there.pulls[variables.number - 1];
		const sha = there.refs.get(p.branch);
		const suites = [{ createdAt: '2026-12-28T10:00:00Z', status: 'COMPLETED', conclusion: 'SUCCESS', workflowRun: { event: 'pull_request', workflow: { databaseId: 1, name: 'ci' } }, checkRuns: { totalCount: there.checks.length, nodes: there.checks } }];
		const commit = { oid: sha, committedDate: there.commits.get(sha).date, checkSuites: { totalCount: 1, nodes: suites }, status: null };
		return { repository: { squashMergeAllowed: true, mergeCommitAllowed: false, pullRequest: { headRefOid: sha, isDraft: p.draft, mergeStateStatus: there.state.toUpperCase(), reviewDecision: null, timelineItems: { nodes: p.ready ? [{ createdAt: p.ready }] : [] }, commits: { totalCount: 1, nodes: [{ commit }] } } } };
	};
	const github = (method, route, sent, query) => {
		const pull = there.pulls[Number(/\/(?:pulls|issues)\/(\d+)/.exec(route)?.[1]) - 1];
		if (route === '/graphql') return { data: graphql(sent) };
		if (method !== 'GET') there.writes.push(`${method} ${route}`);
		if (route === '') return { default_branch: 'main' };
		if (route === '/branches/main') return {};
		if (route === '/rules/branches/main') return [];
		if (route === '/git/ref/heads/main') return { object: { sha: git('rev-parse', 'HEAD') } };
		if (route.startsWith('/git/ref/heads/')) return { object: { sha: there.refs.get(route.slice(15)) } };
		if (route.startsWith('/git/matching-refs/')) return [...there.refs.keys()].map((b) => ({ ref: `refs/heads/${b}` }));
		if (route === '/git/trees') return { sha: there.trees.push(sent.tree) - 1 };
		if (route === '/git/commits') {
			const sha = `c${there.commits.size}`;
			there.commits.set(sha, { ...sent, date: there.now.toISOString() });
			there.onCommit();
			return { sha };
		}
		if (route.startsWith('/git/commits/')) return there.commits.get(route.split('/').at(-1)) ?? { message: 'fix: by hand' };
		if (route === '/git/refs') return there.refs.set(sent.ref.slice(11), sent.sha) && {};
		if (route.startsWith('/git/refs/heads/')) {
			const branch = route.slice(16);
			if (method === 'DELETE') for (const p of there.pulls.filter((one) => one.branch === branch)) p.last ??= there.refs.get(branch);
			return (method === 'DELETE' ? there.refs.delete(branch) : there.refs.set(branch, sent.sha)) && {};
		}
		if (route === '/issues') return there.pulls.filter((p) => p.labels).map((p) => ({ ...p, pull_request: { merged_at: p.merged_at } }));
		if (route.endsWith('/comments')) return there.comments.push(sent.body) && {};
		if (route.endsWith('/labels')) return Object.assign(pull, sent);
		if (route === '/pulls' && method === 'POST') return shown(there.pulls[there.pulls.push({ number: there.pulls.length + 1, node_id: `id${there.pulls.length}`, state: 'open', merged_at: null, ...sent, branch: sent.head, base: { ref: sent.base } }) - 1]);
		if (route === '/pulls' && !query.has('head')) return there.pulls.filter((p) => p.state === query.get('state')).map(shown);
		if (route === '/pulls') return there.pulls.filter((p) => query.get('head') === `o:${p.branch}` && ['all', p.state].includes(query.get('state'))).map(shown);
		if (route.endsWith('/files')) return filesOf(pull).map((f) => ({ filename: f.path, sha: blob(f.content) }));
		if (route.endsWith('/merge')) {
			there.merges.push({ ...sent, number: pull.number });
			for (const { path: file, content } of filesOf(pull)) write(file, content);
			return Object.assign(pull, { state: 'closed', merged_at: there.now.toISOString() });
		}
		if (method === 'PATCH') return Object.assign(pull, sent);
		if (pull) return shown(pull);
		throw new Error(`not expected: ${method} ${route}`);
	};
	const changedon = (url) => {
		if (url.pathname.endsWith('get_source')) return { source: url.searchParams.get('source'), ...DILA, last_read: there.now.toISOString().slice(0, 10), read_every_days: 1 };
		if (url.pathname.endsWith('list_scheduled_changes')) return { scheduled: [], sources_read: [], next_offset: null };
		if (url.pathname.endsWith('get_source_rows')) return { readable: true, state: 'single_source', columns: ['name', 'isEol', 'eolFrom', 'custom.aliases', 'custom.recommendedReplacement', 'Model ID', 'Retirement date'], rows: [['none', 'false', '', '', '', 'none', '']], next_offset: null };
		const reference = url.searchParams.get('reference');
		if (!reference) return { references: Object.keys(there.values).map((r) => ({ reference: r })) };
		if (there.unread.has(reference)) return { reference, readable: false, value: null, since: null };
		return { reference, name: `Name of ${reference}`, source: 'fr-rates', unit: 'percent per year', readable: true, state: 'confirmed', cite: { url: `https://changedon.com/${reference}/` }, proof: { page: 'https://changedon.com/proof/v/' }, publisher: DILA.publisher, ...there.values[reference] };
	};
	const fetch = async (address, { method = 'GET', body } = {}) => {
		const url = new URL(address);
		const route = url.pathname.replace('/repos/o/r', '');
		const sent = body ? JSON.parse(body) : null;
		if (url.hostname !== 'changedon.com') there.onCall(`${method} ${route}`);
		const refused = url.hostname === 'changedon.com' ? null : there.refuse(`${method} ${route}`, sent);
		if (refused) return { ok: false, status: refused, json: async () => ({ message: 'refused' }) };
		const value = url.hostname === 'changedon.com' ? { result: changedon(url) } : github(method, route, sent, url.searchParams);
		return { ok: true, status: 200, json: async () => value };
	};
	const run = (n, hours = 0) => {
		there.now = new Date(day(n).getTime() + hours * 3_600_000);
		there.writes = [];
		return watch({ INPUT_ISSUE: 'true', INPUT_PULL_REQUEST: 'true', INPUT_AUTOMERGE: String(automerge), INPUT_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_WORKSPACE: root }, { fetch, now: there.now, wait: async () => {} });
	};
	const written = (pull = there.pulls[0]) => filesOf(pull).map((f) => f.content).join('');
	return { there, run, write, written };
}

const reasonsOf = (result) => result.warnings.map((a) => `${a.fact}: ${a.reason}`).join('\n');
const heldBy = (pull) => valuesIn(pull.body).filter((line) => line.isKept).map((line) => line.fact);
const uncheck = (pull, fact) => { pull.body = pull.body.split('\n').map((text) => (text.startsWith('- [x]') && text.includes(`\`${fact}\``) ? text.replace('[x]', '[ ]') : text)).join('\r\n'); };
const branchesOf = (there) => there.pulls.map((p) => p.branch);

test('two values or more of one publisher and one day share a pull request; a value alone, another day, another publisher or no day keep their own', async (t) => {
	const { there, run, written } = world(t, A + B + C + lineOf('fr-other-day', '3.05') + lineOf('fr-other-publisher', '7.05') + lineOf('fr-no-day', '5.05'));
	const result = await run(28);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-other-day/3.1', 'changedon/fr-other-publisher/7.1', 'changedon/fr-no-day/5.1']);
	assert.equal(there.pulls[0].title, '3 values of Service Public (DILA), since 2026-12-01');
	assert.deepEqual(there.pulls[0].labels, ['changedon']);
	assert.match(written(), /livret_a_rate = 1\.7;.*\n.*ldds_rate = 1\.7;.*\n.*lep_rate = 2\.7;.*\n.*other_rate = 3\.05;/);
	assert.match(there.commits.get('c0').message, /^chore: set 3 values since 2026-12-01\n\nfr-livret-a-rate to 1\.7\nfr-ldds-rate to 1\.7\nfr-lep-rate to 2\.7$/);
	assert.deepEqual([result.failed, result.pulls.length], [false, 4]);
	assert.deepEqual((await run(29)).pulls, []);
	assert.deepEqual(there.writes, [], 'a second run writes nothing');
});

test('the branch does not name the values: one read a day later joins the open pull request', async (t) => {
	const { there, run, write, written } = world(t, A + B);
	await run(28);
	assert.match(BRANCH, /^changedon\/group\/Service-Public-DILA-\w{8}\/2026-12-01$/);
	write(RATES, A + B + C);
	const result = await run(29);
	assert.equal(there.pulls.length, 1);
	assert.match(result.pulls.join(), /written again: #1 3 values of .* \(in: fr-lep-rate\)/);
	assert.match(written(), /lep_rate = 2\.7/);
	assert.deepEqual(heldBy(there.pulls[0]), ['fr-livret-a-rate', 'fr-ldds-rate', 'fr-lep-rate']);
	assert.equal(there.pulls[0].title, '3 values of Service Public (DILA), since 2026-12-01');
});

test('the text has a checked box per value, with the old, the new, the proof and a hidden mark, and keeps what someone wrote around', async (t) => {
	const { there, run, write } = world(t, A + B);
	await run(28);
	assert.match(there.pulls[0].body, /^- \[x\] `fr-livret-a-rate`: `1\.5` to `1\.7`, \[Name of fr-livret-a-rate\]\(https:\/\/changedon\.com\/fr-livret-a-rate\/\), \[proof\]\(https:\/\/changedon\.com\/proof\/v\/\) <!-- value fr-livret-a-rate 1\.7 2026-12-01 unread -->$/m);
	assert.match(there.pulls[0].body, /\| `src\/rates\.js:2` \| `1\.5` \| `1\.7` \|/);
	assert.doesNotMatch(there.pulls[0].body, /merged by itself/);
	Object.assign(there.pulls[0], { title: 'Rates of December', body: `HOLD\n\n${there.pulls[0].body}\n\nmine` });
	write(RATES, A + B + C);
	await run(29);
	assert.match(there.pulls[0].body, /^HOLD\n[\s\S]*`fr-lep-rate`[\s\S]*mine$/);
	assert.equal(there.pulls[0].title, 'Rates of December');
});

test('a box unchecked takes the value out of the branch and keeps it refused; checked again, it comes back', async (t) => {
	const { there, run, written } = world(t, A + B + C);
	await run(28);
	uncheck(there.pulls[0], 'fr-ldds-rate');
	const result = await run(29);
	assert.match(written(), /livret_a_rate = 1\.7;.*\n.*ldds_rate = 1\.5;.*\n.*lep_rate = 2\.7/);
	assert.match(reasonsOf(result), /fr-ldds-rate: it was unchecked in #1/);
	assert.match(result.pulls.join(), /unchecked: fr-ldds-rate/);
	assert.match(there.pulls[0].body, /- \[ \] `fr-ldds-rate`/);
	await run(30);
	assert.deepEqual([there.pulls.length, there.writes], [1, []]);
	there.pulls[0].body = there.pulls[0].body.replace('- [ ]', '- [x]');
	await run(31);
	assert.match(written(), /ldds_rate = 1\.7/);
});

test('a value unchecked stays refused after the merge, and when every box is unchecked the pull request closes', async (t) => {
	const { there, run, write } = world(t, A + B + C);
	await run(28);
	uncheck(there.pulls[0], 'fr-ldds-rate');
	await run(29);
	Object.assign(there.pulls[0], { state: 'closed', merged_at: 'now' });
	write(RATES, A.replace('1.5', '1.7') + B + C.replace('2.5', '2.7'));
	assert.match(reasonsOf(await run(30)), /fr-ldds-rate: it was unchecked in #1/);
	assert.equal(there.pulls.length, 1);
	const all = world(t, A + B);
	await all.run(28);
	for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate']) uncheck(all.there.pulls[0], fact);
	await all.run(29);
	await all.run(30);
	assert.deepEqual([all.there.pulls.length, all.there.pulls[0].state, all.there.refs.size], [1, 'closed', 0]);
});

test('a pull request closed refuses every value it holds, not the ones that come after', async (t) => {
	const { there, run, write } = world(t, A + B);
	await run(28);
	there.pulls[0].state = 'closed';
	write(RATES, A + B + C);
	const result = await run(29);
	assert.match(reasonsOf(result), /fr-livret-a-rate: #1 was closed[\s\S]*fr-ldds-rate: #1 was closed/);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-lep-rate/2.7']);
	const two = world(t, A + B);
	await two.run(28);
	two.there.pulls[0].state = 'closed';
	two.write(RATES, A + B + C + D);
	await two.run(29);
	assert.deepEqual(two.there.pulls.map((p) => [p.branch, heldBy(p).length]), [[BRANCH, 2], [BRANCH, 2]]);
	assert.deepEqual(heldBy(two.there.pulls[1]), ['fr-lep-rate', 'fr-cel-rate']);
});

test('a refusal made before, on the branch of one value, still holds', async (t) => {
	const { there, run, write } = world(t, A);
	await run(28);
	there.pulls[0].state = 'closed';
	write(RATES, A + B + C);
	const result = await run(29);
	assert.deepEqual(heldBy(there.pulls[1]), ['fr-ldds-rate', 'fr-lep-rate']);
	assert.match(reasonsOf(result), /fr-livret-a-rate: #1 was closed: the same change is not proposed again/);
});

test('a pull request of one value already open stays as it is', async (t) => {
	const { there, run, write } = world(t, A);
	await run(28);
	const { body, title } = there.pulls[0];
	write(RATES, A + B + C);
	await run(29);
	assert.deepEqual([there.pulls[0].state, there.pulls[0].title, there.pulls[0].body], ['open', title, body]);
	assert.deepEqual(heldBy(there.pulls[1]), ['fr-ldds-rate', 'fr-lep-rate']);
});

test('the merge is judged value by value: one over the gap leaves for its own pull request with the reason, the others merge, and the trace names each', async (t) => {
	const { there, run } = world(t, A + B + D.replace('1.15', '0.5'), { automerge: true });
	there.values['fr-cel-rate'].previous.value = '0.5';
	await run(28);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-cel-rate/1.25']);
	assert.match(there.pulls[1].body, /Not merged by itself: the gap with the old value is 150 %/);
	assert.match(there.pulls[0].body, /Not merged by itself: `fr-livret-a-rate`, `fr-ldds-rate`: the same value must be read at the publisher 2 days in a row; first read on 2026-12-28/);
	const result = await run(29);
	assert.deepEqual(there.merges.map((m) => m.number), [1]);
	assert.match(there.merges[0].commit_title, /^2 values of Service Public \(DILA\), since 2026-12-01 \(#1\)$/);
	assert.match(there.merges[0].commit_message, /^fr-livret-a-rate:\nsrc\/rates\.js:1: 1\.5 to 1\.7\n[\s\S]*Read at Service Public \(DILA\) on 2026-12-28 and 2026-12-29[\s\S]*\nfr-ldds-rate:\nsrc\/rates\.js:2: 1\.5 to 1\.7\n[\s\S]*Gap: 13\.3 %\n\nMerged by the changedon action\.$/);
	assert.match(result.pulls.join(), /merged: #1 fr-livret-a-rate, fr-ldds-rate/);
	assert.match(there.pulls[0].body, /Merged by itself, checks green: `fr-livret-a-rate` read at the publisher on 2026-12-28 and 2026-12-29/);
	assert.ok(!there.refs.has(BRANCH));
});

test('a value that arrives while the others wait joins with its own reading, and theirs go on', async (t) => {
	const { there, run, write } = world(t, A + B, { automerge: true });
	await run(28);
	write(RATES, A + B + C);
	await run(28, 3);
	assert.deepEqual(valuesIn(there.pulls[0].body).map((v) => v.first), ['2026-12-28', '2026-12-28', '2026-12-28']);
	there.checks = [{ name: 'gate', status: 'IN_PROGRESS', conclusion: null }];
	await run(29);
	assert.equal(there.merges.length, 0);
	write(RATES, A + B + C + D);
	await run(30);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-cel-rate/1.25'], 'the ones that are ready do not wait for it');
	assert.deepEqual(valuesIn(there.pulls[0].body).map((v) => [v.first, v.last]), Array(3).fill(['2026-12-28', '2026-12-30']));
	there.checks = GREEN;
	await run(31);
	assert.deepEqual(there.merges.map((m) => m.number), [1, 2].slice(0, there.merges.length));
	assert.match(there.merges[0].commit_message, /fr-lep-rate/);
});

test('what is ready merges, and a value that started its readings later leaves for its own pull request', async (t) => {
	const { there, run } = world(t, A + B + C, { automerge: true });
	await run(28);
	there.pulls[0].body = there.pulls[0].body.replace(/(value fr-lep-rate \S+ \S+) read \S+ to \S+/, '$1 unread');
	const result = await run(29);
	assert.match(result.pulls.join(), /out: fr-lep-rate/);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-lep-rate/2.7']);
	assert.match(there.pulls[1].body, /first read on 2026-12-29/);
	assert.equal(there.merges.length, 0);
	await run(29, 2);
	assert.deepEqual(there.merges.map((m) => m.number), [1]);
	assert.doesNotMatch(there.merges[0].commit_message, /fr-lep-rate/);
	await run(30);
	await run(30, 2);
	assert.deepEqual(there.merges.map((m) => m.number), [1, 2]);
});

test('a commit added by someone: the group is not written again, it says so, and a new value opens its own', async (t) => {
	for (const automerge of [false, true]) {
		const { there, run, write } = world(t, A + B, { automerge });
		await run(28);
		there.commits.set('hand', { message: 'chore: set 2 values since 2026-12-01', tree: there.commits.get('c0').tree, date: '2026-12-28T11:00:00Z' });
		there.refs.set(BRANCH, 'hand');
		write(RATES, A + B + C);
		const result = await run(29);
		assert.equal(there.refs.get(BRANCH), 'hand');
		assert.match(reasonsOf(result), /fr-livret-a-rate: #1: it holds other commits/);
		assert.match(there.pulls[0].body, automerge ? /Not merged by itself: it holds other commits/ : /Not written again: it holds other commits/);
		assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-lep-rate/2.7']);
		assert.equal(there.merges.length, 0);
	}
});

test('a merge undone by someone is proposed again, alone, and never merged again', async (t) => {
	const { there, run, write } = world(t, A + B + C, { automerge: true });
	await run(28);
	await run(29);
	assert.equal(there.merges.length, 1);
	write(RATES, A.replace('1.5', '1.7') + B + C);
	for (const n of [30, 31, 32]) assert.match(reasonsOf(await run(n)), /fr-ldds-rate: #\d is not merged by itself: #1 already merged this change/);
	assert.equal(there.merges.length, 1);
	assert.deepEqual(branchesOf(there).slice(1).sort(), ['changedon/fr-ldds-rate/1.7', 'changedon/fr-lep-rate/2.7']);
});

test('values announced wait in one draft, taken out of draft on the day', async (t) => {
	const next = (from, value) => ({ value: from, since: '2026-01-01', previous: null, next: { value, from: '2026-12-30' } });
	const { there, run } = world(t, A + B);
	Object.assign(there.values, { 'fr-livret-a-rate': next('1.5', '1.7'), 'fr-ldds-rate': next('1.5', '1.7') });
	await run(28);
	assert.equal(there.pulls.length, 1);
	assert.deepEqual([there.pulls[0].draft, there.pulls[0].title], [true, '2 values of Service Public (DILA), in force from 2026-12-30']);
	assert.match(there.pulls[0].body, /^Announced, not in force yet: this stays a draft until 2026-12-30/m);
	for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate']) there.values[fact] = { value: '1.7', since: '2026-12-30', previous: { value: '1.5' } };
	const result = await run(30);
	assert.match(result.pulls.join(), /ready: #1/);
	assert.deepEqual([there.pulls[0].draft, there.pulls[0].title], [false, '2 values of Service Public (DILA), since 2026-12-30']);
	assert.doesNotMatch(there.pulls[0].body, /Announced/);
});

test('where no draft can open, the values announced are told and no branch is left', async (t) => {
	const { there, run } = world(t, A + B);
	for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate']) there.values[fact] = { value: '1.5', since: '2026-01-01', previous: null, next: { value: '1.7', from: '2027-02-01' } };
	there.refuse = (route) => (route === 'POST /pulls' ? 422 : null);
	const result = await run(28);
	assert.match(reasonsOf(result), /fr-livret-a-rate: 1\.7 is announced for 2027-02-01; no draft[\s\S]*fr-ldds-rate: 1\.7 is announced/);
	assert.deepEqual([there.refs.size, result.errors], [0, []]);
});

test('a value corrected by hand, unmarked or changed by its publisher leaves; with none left, the pull request closes and refuses nothing', async (t) => {
	const { there, run, write, written } = world(t, A + B + C);
	await run(28);
	write(RATES, A.replace('1.5', '1.7') + B.replace(/ \/\/.*/, '') + C);
	await run(29);
	assert.deepEqual(heldBy(there.pulls[0]), ['fr-lep-rate']);
	assert.equal(there.pulls[0].title, '1 value of Service Public (DILA), since 2026-12-01');
	there.values['fr-lep-rate'].value = '2.8';
	await run(30);
	assert.match(written(), /lep_rate = 2\.8/);
	write(RATES, C.replace('2.5', '2.8'));
	await run(31);
	assert.deepEqual([there.pulls[0].state, there.refs.size, there.comments], ['closed', 0, ['Closed: no value is left to write here.']]);
	write(RATES, C);
	await run(31, 2);
	assert.equal(there.pulls.length, 2, 'closed by the action, it is no refusal');
});

test('a day moved by the publisher moves the group, and what was unchecked stays refused', async (t) => {
	const { there, run } = world(t, A + B + C);
	const announce = (from) => { for (const [fact, old, value] of [['fr-livret-a-rate', '1.5', '1.7'], ['fr-ldds-rate', '1.5', '1.7'], ['fr-lep-rate', '2.5', '2.7']]) there.values[fact] = { value: old, since: '2026-01-01', previous: null, next: { value, from } }; };
	announce('2027-02-01');
	await run(28);
	uncheck(there.pulls[0], 'fr-ldds-rate');
	announce('2027-02-10');
	const result = await run(29);
	assert.deepEqual(there.pulls.map((p) => p.state), ['closed', 'open']);
	assert.deepEqual(heldBy(there.pulls[1]), ['fr-livret-a-rate', 'fr-lep-rate']);
	assert.match(reasonsOf(result), /fr-ldds-rate: it was unchecked in #1/);
	assert.match(reasonsOf(await run(30)), /fr-ldds-rate: it was unchecked in #1/);
});

test('a value that could not be read today freezes the group, and nothing is taken out', async (t) => {
	const { there, run } = world(t, A + B + C, { automerge: true });
	await run(28);
	there.unread.add('fr-ldds-rate');
	const result = await run(29);
	assert.match(reasonsOf(result), /fr-livret-a-rate: #1: fr-ldds-rate could not be read today/);
	assert.deepEqual([there.writes, there.merges, heldBy(there.pulls[0]).length], [[], [], 3]);
});

test('a value no longer confirmed leaves, refuses nothing, and comes back once it is', async (t) => {
	const { there, run, written } = world(t, A + B + C);
	await run(28);
	there.values['fr-ldds-rate'].state = 'pending';
	await run(29);
	assert.deepEqual(heldBy(there.pulls[0]), ['fr-livret-a-rate', 'fr-lep-rate']);
	assert.match(written(), /ldds_rate = 1\.5/);
	there.values['fr-ldds-rate'].state = 'confirmed';
	await run(30);
	assert.match(written(), /ldds_rate = 1\.7/);
});

test('a box used, or a commit pushed, while the branch is written is never lost', async (t) => {
	for (const disturb of [(there) => uncheck(there.pulls[0], 'fr-livret-a-rate'), (there) => there.refs.set(BRANCH, 'hand')]) {
		const { there, run, write } = world(t, A + B);
		await run(28);
		write(RATES, A + B + C);
		there.onCommit = () => { there.onCommit = () => {}; disturb(there); };
		const before = there.refs.get(BRANCH);
		const result = await run(29);
		assert.match(reasonsOf(result), /#1: it changed during this run/);
		assert.ok([before, 'hand'].includes(there.refs.get(BRANCH)));
	}
});

test('a box unchecked at any moment of a run is never checked again, and its value never merges after', async (t) => {
	for (const automerge of [false, true]) for (const green of [true, false]) for (let moment = 1; moment <= 60; moment += 1) {
		const { there, run, write } = world(t, A + B + C, { automerge });
		await run(28);
		if (!green) there.checks = [{ name: 'gate', status: 'IN_PROGRESS', conclusion: null }];
		if (!automerge) write(RATES, A + B + C + D);
		let calls = 0;
		let isUnchecked = false;
		let mergesBefore = 0;
		there.onCall = (route) => {
			// GitHub has no way to write a text only if it has not changed: between the last look and the write, nothing can be seen.
			if ((calls += 1) !== moment || route === 'PATCH /pulls/1') return;
			isUnchecked = true;
			uncheck(there.pulls[0], 'fr-ldds-rate');
			mergesBefore = there.merges.length;
		};
		await run(29);
		there.onCall = () => {};
		if (calls < moment) break;
		if (!isUnchecked) continue;
		const where = `automerge ${automerge}, green ${green}, call ${moment}`;
		assert.equal(valuesIn(there.pulls[0].body).find((v) => v.fact === 'fr-ldds-rate').isKept, false, where);
		there.checks = GREEN;
		const isMergedNow = there.merges.length > 0;
		await run(30);
		await run(31);
		if (!isMergedNow && !mergesBefore) for (const m of there.merges) assert.doesNotMatch(m.commit_message, /fr-ldds-rate/, where);
		assert.ok(!branchesOf(there).includes('changedon/fr-ldds-rate/1.7'), where);
	}
});

test('a pull request closed while the run reads is not written, and refuses what it held only', async (t) => {
	const { there, run, write } = world(t, A + B);
	await run(28);
	write(RATES, A + B + C);
	there.onCall = (route) => { if (route === 'GET /pulls/1') there.pulls[0].state = 'closed'; };
	await run(29);
	there.onCall = () => {};
	assert.equal(heldBy(there.pulls[0]).length, 2);
	assert.equal(there.pulls.length, 1);
	await run(30);
	assert.deepEqual(branchesOf(there), [BRANCH, 'changedon/fr-lep-rate/2.7']);
});

test('a value about to leave, unchecked while the branch is written, is not proposed alone', async (t) => {
	const { there, run } = world(t, A + B + C, { automerge: true });
	await run(28);
	there.pulls[0].body = there.pulls[0].body.replace(/(value fr-lep-rate \S+ \S+) read \S+ to \S+/, '$1 unread');
	there.onCommit = () => { there.onCommit = () => {}; uncheck(there.pulls[0], 'fr-lep-rate'); };
	await run(29);
	await run(30);
	await run(31);
	assert.deepEqual(branchesOf(there), [BRANCH]);
	assert.doesNotMatch(there.merges.map((m) => m.commit_message).join(), /fr-lep-rate/);
});

test('a refusal holds when the publisher no longer gives the day', async (t) => {
	const { there, run } = world(t, A + B + C, { automerge: true });
	await run(28);
	uncheck(there.pulls[0], 'fr-ldds-rate');
	there.values['fr-ldds-rate'].since_is_minimum = true;
	for (const n of [28, 29, 30]) assert.match(reasonsOf(await run(n, 2)), /fr-ldds-rate: it was unchecked in #1/);
	assert.deepEqual(branchesOf(there), [BRANCH]);
});

test('a refused value whose own pull request is open never merges by itself', async (t) => {
	const { there, run } = world(t, A + B + C, { automerge: true });
	await run(28);
	uncheck(there.pulls[0], 'fr-ldds-rate');
	there.commits.set('mine', { ...there.commits.get('c0') });
	there.refs.set('changedon/fr-ldds-rate/1.7', 'mine');
	there.pulls.push({ number: 2, node_id: 'id9', state: 'open', merged_at: null, title: 'mine', body: '', branch: 'changedon/fr-ldds-rate/1.7', base: { ref: 'main' } });
	for (const n of [29, 30, 31]) await run(n, 2);
	assert.deepEqual(there.merges.map((m) => m.number), [1]);
});

test('an address that fails once costs the values it was asked for, not the run', async (t) => {
	const { there, run } = world(t, A + B + lineOf('fr-other-day', '3.05') + lineOf('fr-other-publisher', '7.05'));
	let isFirst = true;
	there.refuse = (route) => (route === 'GET /pulls' && isFirst ? ((isFirst = false), 502) : null);
	const result = await run(28);
	assert.deepEqual([there.pulls.length, result.errors.length], [2, 1]);
	await run(29);
	assert.equal(there.pulls.length, 3);
});

test('a mark someone spoiled stops nothing', async (t) => {
	const { there, run } = world(t, A + B);
	await run(28);
	there.pulls[0].body = there.pulls[0].body.replace('value fr-ldds-rate', 'value %E0%A4%A');
	const result = await run(29);
	assert.deepEqual(result.errors, []);
	assert.equal(valuesIn(there.pulls[0].body).filter((v) => v.fact === 'fr-ldds-rate').length, 1);
});

test('a day moved on a group that holds the commit of someone opens no second one', async (t) => {
	const { there, run } = world(t, A + B);
	await run(28);
	there.commits.set('hand', { message: 'fix: by hand', tree: 0, date: '2026-12-28T11:00:00Z' });
	there.refs.set(BRANCH, 'hand');
	for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate']) there.values[fact].since = '2026-12-05';
	assert.match(reasonsOf(await run(29)), /fr-livret-a-rate: #1: it holds other commits/);
	assert.equal(there.pulls.length, 1);
});

test('a run stopped between the text and the branch is taken up by the next one', async (t) => {
	const { there, run, write, written } = world(t, A + B);
	await run(28);
	write(RATES, A + B + C);
	there.refuse = (route) => (route.startsWith('PATCH /git/refs/') ? 500 : null);
	assert.equal((await run(29)).errors.length, 1);
	assert.equal(there.pulls.length, 1);
	there.refuse = () => null;
	await run(30);
	assert.match(written(), /lep_rate = 2\.7/);
	assert.equal(there.pulls.length, 1);
});

test('two references marked on one number are never written together', async (t) => {
	const { there, run } = world(t, `<p>\n<!-- ${MARK} fr-livret-a-rate -->\n<!-- ${MARK} fr-ldds-rate -->\n</p>\n`);
	await run(28);
	assert.equal(there.pulls.length, 0);
});

test('a branch in conflict is written again, without the readings lost', async (t) => {
	const { there, run, write, written } = world(t, A + B);
	await run(28);
	write(RATES, `// rates\n${A}${B}`);
	assert.deepEqual((await run(29)).pulls, [], 'a file that moved elsewhere is no reason to write again');
	there.state = 'dirty';
	await run(30);
	assert.match(written(), /^\/\/ rates\n.*= 1\.7/);
	const merging = world(t, A + B, { automerge: true });
	await merging.run(28);
	merging.write(RATES, `// rates\n${A}${B}`);
	await merging.run(29);
	assert.deepEqual(valuesIn(merging.there.pulls[0].body).map((v) => v.first), ['2026-12-28', '2026-12-28']);
	await merging.run(29, 2);
	assert.equal(merging.there.merges.length, 1);
});

test('a text whose list was taken out, or another target, is left to someone', async (t) => {
	for (const change of [{ body: 'mine' }, { base: { ref: 'release' } }]) {
		const { there, run, write } = world(t, A + B, { automerge: true });
		await run(28);
		Object.assign(there.pulls[0], change);
		write(RATES, A + B + C);
		await run(29);
		assert.equal(there.refs.get(BRANCH), 'c0');
		assert.equal(there.merges.length, 0);
	}
});

test('a token that cannot list the issues forgets no refusal when the day moves and the branch is gone', async (t) => {
	for (const automerge of [false, true]) {
		const { there, run } = world(t, A + B + C, { automerge });
		there.refuse = (route) => (route === 'GET /issues' ? 403 : null);
		await run(26);
		uncheck(there.pulls[0], 'fr-ldds-rate');
		for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate', 'fr-lep-rate']) there.values[fact].since = '2026-12-05';
		for (const n of [27, 28, 29, 30]) await run(n);
		assert.deepEqual(there.pulls.map((p) => heldBy(p).includes('fr-ldds-rate')), [false, false]);
		assert.doesNotMatch(there.merges.map((m) => m.commit_message).join(), /fr-ldds-rate/);
	}
});

test('the closed pull request of a fork refuses nothing', async (t) => {
	const { there, run } = world(t, A + B);
	there.refuse = (route) => (route === 'GET /issues' ? 403 : null);
	there.pulls.push({ number: 1, node_id: 'id0', state: 'closed', merged_at: null, title: 'x', from: 'someone/r', branch: 'changedon/group/x/2026-12-01', base: { ref: 'main' }, body: `- [ ] x <!-- value fr-livret-a-rate 1.7 ${SINCE} unread -->` });
	await run(28);
	assert.deepEqual(heldBy(there.pulls[1]), ['fr-livret-a-rate', 'fr-ldds-rate']);
});

test('a box unchecked during the run that moves the day is kept, whatever the moment', async (t) => {
	for (let moment = 1; moment <= 40; moment += 1) {
		const { there, run } = world(t, A + B + C, { automerge: true });
		await run(26);
		for (const fact of ['fr-livret-a-rate', 'fr-ldds-rate', 'fr-lep-rate']) there.values[fact].since = '2026-12-05';
		let calls = 0;
		let isUnchecked = false;
		there.onCall = (route) => {
			if ((calls += 1) !== moment || route === 'PATCH /pulls/1' || there.pulls[0].state !== 'open' || !heldBy(there.pulls[0]).includes('fr-ldds-rate')) return;
			isUnchecked = true;
			uncheck(there.pulls[0], 'fr-ldds-rate');
		};
		await run(27);
		there.onCall = () => {};
		if (calls < moment) break;
		for (const n of [28, 29, 30]) await run(n);
		if (isUnchecked) assert.doesNotMatch(there.merges.map((m) => m.commit_message).join(), /fr-ldds-rate/, `call ${moment}`);
	}
});

test('a group that holds the commit of someone keeps a value that loses its day', async (t) => {
	const { there, run } = world(t, A + B);
	await run(28);
	there.commits.set('hand', { message: 'fix: by hand', tree: 0, date: '2026-12-28T11:00:00Z' });
	there.refs.set(BRANCH, 'hand');
	there.values['fr-ldds-rate'].since_is_minimum = true;
	await run(29);
	assert.equal(there.pulls.length, 1);
});

test('a label that cannot be listed is no failure', async (t) => {
	const { there, run } = world(t, A + B);
	there.refuse = (route) => (route === 'GET /issues' ? 403 : null);
	await run(28);
	assert.equal(there.pulls.length, 1);
});
