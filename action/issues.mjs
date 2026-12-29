// Opens one issue for each fact that needs someone to choose, and follows the day when its publisher moves it.
import { signed } from './attribution.mjs';
import { code, told } from '../client/src/check/finding.mjs';
import { whenOf } from '../client/src/check/period.mjs';
import { markOf, toldWhen, whenMark } from '../client/src/check/telling.mjs';

/** The issue of a finding, with links to the lines and the mark that recognises it on the next run. */
export function issueOf(finding, today, { server, repository, sha, attribution }) {
	const address = (file) => file.split('/').map((part) => encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)).join('/');
	const link = ({ path: file, line }) => (sha ? `[${code(`${file}:${line}`)}](${server}/${repository}/blob/${sha}/${address(file)}#L${line})` : code(`${file}:${line}`));
	return signed(told(finding, today, { link, after: ['', markOf(finding.fact), ...(finding.ends ? [whenMark(finding)] : [])] }), { attribution });
}

/** Every issue of a label, open or closed. */
export async function everyIssue(github, label) {
	const issues = [];
	for (let page = 1; ; page += 1) {
		const listed = await github(`/issues?state=all&labels=${label}&per_page=100&page=${page}`);
		// GitHub lists the pull requests with the issues.
		issues.push(...listed.filter((issue) => !issue.pull_request));
		if (listed.length < 100) return issues;
	}
}

/** Tells the new day in an open issue: its title, its first line and its mark change, whatever else was written there stays. */
async function moveIssue(known, finding, issue, github) {
	const before = toldWhen(known);
	const now = whenOf(finding);
	const [first] = issue.body.split('\n');
	const lines = known.body.split('\n').map((line) => (line === `<!-- ends ${before} -->` ? whenMark(finding) : line.startsWith('**') && line.includes(before) ? first : line));
	const body = lines.includes(whenMark(finding)) ? lines : [...lines, whenMark(finding)];
	await github(`/issues/${known.number}`, { method: 'PATCH', body: JSON.stringify({ title: known.title.replace(/(?:ends|ended) (?=(?:on|in) )/, () => / (ends|ended) (?:on|in) /.exec(issue.title)[1] + ' ').replace(before, now), body: body.join('\n') }) });
	await github(`/issues/${known.number}/comments`, { method: 'POST', body: JSON.stringify({ body: finding.precision ? `The publisher gives no day: ${before.slice(3)} becomes ${now.slice(3)}.` : `The day moved from ${before.slice(3)} to ${now.slice(3)}.` }) });
}

const goneMark = (fact) => markOf(fact).replace('changedon:', 'changedon-gone:');

/** Closes the open issues of an end the files no longer hold. The mark changes with it: opened again by someone, an issue is theirs. */
async function closeGone(existing, findings, { github, wait }) {
	const held = new Set(findings.map(({ fact }) => fact));
	const done = [];
	for (const issue of existing.filter((e) => e.state === 'open')) {
		const fact = /<!-- changedon:(\S+) -->/.exec(issue.body ?? '')?.[1];
		if (!fact || held.has(fact) || !issue.body.includes('<!-- ends ')) continue;
		await wait();
		await github(`/issues/${issue.number}/comments`, { method: 'POST', body: JSON.stringify({ body: 'Closed: the files read no longer hold it.' }) });
		await github(`/issues/${issue.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed', body: issue.body.replace(markOf(fact), goneMark(fact)) }) });
		done.push(`closed: #${issue.number} ${issue.title}`);
	}
	return done;
}

/**
 * Opens the issue of each finding once, and closes the one of an end that left the files. When the publisher moved the day, the open issue is corrected; a closed one stays closed.
 * A `far` finding opens nothing: it only corrects the issue opened when its day was closer.
 */
export async function tellUses(findings, today, context, { github, label, wait }) {
	const existing = await everyIssue(github, label);
	const done = await closeGone(existing, findings, { github, wait });
	for (const { far, ...finding } of findings) {
		const issue = issueOf(finding, today, context);
		const known = existing.find((e) => e.body?.includes(markOf(finding.fact)));
		const before = known && toldWhen(known);
		const moved = known?.state === 'open' && finding.ends && before && before !== whenOf(finding);
		if (known ? !moved : far) continue;
		if (done.length) await wait();
		if (moved) await moveIssue(known, finding, issue, github);
		else await github('/issues', { method: 'POST', body: JSON.stringify({ ...issue, labels: [label] }) });
		done.push(`${moved ? 'moved' : 'opened'}: ${issue.title}`);
	}
	return done;
}
