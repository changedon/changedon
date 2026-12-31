// Opens one issue for each fact that needs someone to choose, and follows the day when its publisher moves it.
import { signed } from './attribution.mjs';
import { stepsOf } from './steps.mjs';
import { code, told } from '../client/src/check/finding.mjs';
import { whenOf } from '../client/src/check/period.mjs';
import { markOf, toldWhen, whenMark } from '../client/src/check/telling.mjs';

/** The issue of a finding, with links to the lines and the mark that recognises it on the next run. */
export function issueOf(finding, today, { server, repository, sha, attribution }) {
	const address = (file) => file.split('/').map((part) => encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)).join('/');
	const link = ({ path: file, line }) => (sha ? `[${code(`${file}:${line}`)}](${server}/${repository}/blob/${sha}/${address(file)}#L${line})` : code(`${file}:${line}`));
	return signed(told(finding, today, { link, after: [...stepsOf(finding), '', markOf(finding.fact), ...(finding.ends ? [whenMark(finding)] : [])] }), { attribution });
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

const PLACE = /^\| \[?`(.+?):\d+`/gm;

/** The version or the model of a fact as a word of its own, whatever way of writing it the readers know. */
function nameOf(fact) {
	const id = fact.slice(fact.indexOf('/') + 1).replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, '');
	return new RegExp(`(?<![\\w.-])v?${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`);
}

/** Whether an issue tells an end the repository no longer holds: its date is still published, no file uses it, and each file it lists was deleted, or read without its name. */
function isGone({ body }, { unused, files, tracked }) {
	const fact = /<!-- changedon:(\S+) -->/.exec(body ?? '')?.[1];
	if (!unused.has(fact) || !body.includes('<!-- ends ') || / more places? \|/.test(body)) return false;
	return [...body.matchAll(PLACE)].every(([, path]) => (files.has(path) ? !nameOf(fact).test(files.get(path).text) : !tracked.has(path)));
}

/** Whether the files read are the last commit of the default branch: another branch says nothing of what the repository holds. */
async function isOnDefault({ head }, github) {
	const { default_branch: base } = await github('');
	return (await github(`/git/ref/heads/${base}`)).object.sha === head;
}

/** Closes the open issues of an end that left the files. The mark changes with it: opened again by someone, an issue is theirs. */
async function closeGone(existing, files, { github, wait }) {
	const gone = existing.filter((issue) => issue.state === 'open' && isGone(issue, files));
	const done = [];
	if (!gone.length || !(await isOnDefault(files, github))) return done;
	for (const issue of gone) {
		await wait();
		try {
			await github(`/issues/${issue.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed', body: issue.body.replace('<!-- changedon:', '<!-- changedon-gone:') }) });
			await wait();
			await github(`/issues/${issue.number}/comments`, { method: 'POST', body: JSON.stringify({ body: 'Closed: the files read no longer hold it.' }) });
			done.push(`closed: #${issue.number} ${issue.title}`);
		} catch (error) {
			done.push(`not closed: #${issue.number} ${issue.title}: ${error.message}`);
		}
	}
	return done;
}

/**
 * Opens the issue of each finding once, and closes the one of an end that left the files. When the publisher moved the day, the open issue is corrected; a closed one stays closed.
 * A `far` finding opens nothing: it only corrects the issue opened when its day was closer.
 */
export async function tellUses(findings, files, today, context, { github, label, wait }) {
	const existing = await everyIssue(github, label);
	const done = await closeGone(existing, files, { github, wait });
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
