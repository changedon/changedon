// Opens one issue for each value of a page that is no longer the one in force. Never a pull request: a page does not say where its number lives.
import { signed } from './attribution.mjs';
import { everyIssue } from './issues.mjs';
import { told } from '../client/src/check/finding.mjs';

/** What recognises the issue of a value on the next run: the same reference with another value is another issue. */
export const pageMark = ({ fact, new: value }) => `<!-- changedon-page:${fact} ${value} -->`;

const link = ({ path: address, line }) => `[${address.replace(/[[\]`|<>]/g, encodeURIComponent)}](${address.replace(/[()<>]/g, encodeURIComponent)}), line ${line}`;

/** The issue of a value read in a page, with the address of each place. */
export function pageIssueOf(finding, today, { attribution }) {
	const after = ['', 'Read in the page as it is online: correct the value where the page takes it from, this issue names no file.', '', pageMark(finding)];
	return signed(told(finding, today, { link, after }), { attribution });
}

/** Opens the issue of each finding once; closed, it is not opened again for the same value. Returns what was done. */
export async function tellPages(findings, today, { attribution }, { github, label, wait }) {
	if (!findings.length) return [];
	const existing = await everyIssue(github, label);
	const done = [];
	for (const finding of findings) {
		if (existing.some((issue) => issue.body?.includes(pageMark(finding)))) continue;
		if (done.length) await wait();
		const issue = pageIssueOf(finding, today, { attribution });
		await github('/issues', { method: 'POST', body: JSON.stringify({ ...issue, labels: [label] }) });
		done.push(`opened: ${issue.title}`);
	}
	return done;
}
