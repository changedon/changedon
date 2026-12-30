// Opens one dated issue when a publisher is due to give the next value of a marked reference and has not published it yet. Nothing else: no file is changed.
import { signed } from './attribution.mjs';
import { everyIssue } from './issues.mjs';
import { code } from '../client/src/check/finding.mjs';

/** How many days before the day the issue opens. */
export const REVIEW_WITHIN = 30;
const DAY_MS = 86_400_000;

/** What recognises the issue of a day on the next run: the same reference due on another day is another issue. */
export const reviewMark = ({ fact, from }) => `<!-- changedon-review:${fact} ${from} -->`;

/** The reviews whose day is close enough to tell. */
export const dueOf = (reviews, today) => reviews.filter(({ from }) => (Date.parse(from) - Date.parse(today)) / DAY_MS <= REVIEW_WITHIN);

/** One line of the job summary for a value that is due. */
export const dueLine = ({ name, value, from, places }) => `${name}: ${value} today, the next value is due on ${from} and not published yet (${places.map((p) => `${p.path}:${p.line}`).join(', ')})`;

/** The issue of a value that is due, with each place that holds the one in force. */
export function reviewIssueOf(review, today, { attribution }) {
	const { name, publisher, value, from, page, proof, places } = review;
	const lines = [
		`**${name}** (${publisher}) is ${code(value)} today. The publisher is due to give the next value for ${from}, and has not published it yet.`,
		'',
		'| Where | Value |',
		'| --- | --- |',
		...places.map((p) => `| ${code(`${p.path}:${p.line}`)} | ${code(value)} |`),
		'',
		`Read on ${today}: ${page}`
	];
	if (proof) lines.push(`Proof of the version read: ${proof}`);
	lines.push('', `Nothing is changed. Once the publisher gives the value, the action tells it before ${from}. Closing this issue changes nothing: it is not opened again for that day.`, '', reviewMark(review));
	return signed({ title: `${name}: next value due on ${from}`, body: lines.join('\n') }, { attribution });
}

/** Opens the issue of each review once; closed, it is not opened again for the same day. Returns what was done. */
export async function tellReviews(reviews, today, { attribution }, { github, label, wait }) {
	if (!reviews.length) return [];
	const existing = await everyIssue(github, label);
	const done = [];
	for (const review of reviews) {
		if (existing.some((issue) => issue.body?.includes(reviewMark(review)))) continue;
		if (done.length) await wait();
		const issue = reviewIssueOf(review, today, { attribution });
		await github('/issues', { method: 'POST', body: JSON.stringify({ ...issue, labels: [label] }) });
		done.push(`opened: ${issue.title}`);
	}
	return done;
}
