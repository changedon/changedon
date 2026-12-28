// The command "changedon gitlab", made for a GitLab CI/CD job: the reading of "changedon check", told by the GitLab API.
import { FORMATS, exitCodeOf, readOptions, READ_OPTIONS, writeReport } from './check/cli.mjs';
import { told } from './check/finding.mjs';
import { edited } from './check/marked.mjs';
import { whenOf } from './check/period.mjs';
import { readRepository, resultOf } from './check/repository.mjs';
import { branchOf, homeOf, LABEL, markOf, messageOf, OWN_MESSAGE, toldWhen, whenMark } from './check/telling.mjs';

const ANSWER_MAX_MS = 30_000;
const DRAFT = 'Draft: ';
const TOKEN = 'CHANGEDON_GITLAB_TOKEN';

export const USAGE = `changedon gitlab [folder] [options]

Runs in a GitLab CI/CD job. Tells what "changedon check" finds in the job log and, when asked, in the project.
Issues and merge requests need a token in ${TOKEN}: the token of a job cannot open them.

  --report <file>      write a Code Quality report there
  --issues             open an issue for each fact that needs someone to choose, once
  --merge-requests     open a merge request for each marked fact that changed, once
  --dry-run            open, close or change nothing
  --within, --ignore, --fail-on-finding, --fail-on-error   as in "changedon check"`;

const OPTIONS = { ...READ_OPTIONS, report: { type: 'string' }, issues: { type: 'boolean', default: false }, 'merge-requests': { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false } };

function gitlabFor(vars, send, userAgent) {
	const project = `${vars.CI_API_V4_URL}/projects/${vars.CI_PROJECT_ID}`;
	return async (path, body, method = body ? 'POST' : 'GET') => {
		const response = await send(`${project}${path}`, { method, headers: { 'private-token': vars[TOKEN], 'user-agent': userAgent, 'content-type': 'application/json' }, signal: AbortSignal.timeout(ANSWER_MAX_MS), ...(body ? { body: JSON.stringify(body) } : {}) });
		const answer = await response.json().catch(() => ({}));
		if (response.ok) return answer;
		const said = typeof answer.message === 'string' ? answer.message : JSON.stringify(answer.message ?? answer.error ?? '');
		throw new Error(`GitLab answered ${response.status} on ${path.split('?')[0]}: ${said}. The token in ${TOKEN} needs the scope "api" and the role Developer on this project`);
	};
}

/** Every item of a list of the project. */
async function everyPage(gitlab, path) {
	const all = [];
	for (let page = 1; ; page += 1) {
		const listed = await gitlab(`${path}&per_page=100&page=${page}`);
		all.push(...listed);
		if (listed.length < 100) return all;
	}
}

const linkIn = (vars) => {
	const address = (path) => path.split('/').map(encodeURIComponent).join('/');
	return ({ path, line }) => `[\`${`${path}:${line}`.replace(/[`\r\n|]/g, ' ')}\`](${vars.CI_PROJECT_URL}/-/blob/${vars.CI_COMMIT_SHA}/${address(path)}#L${line})`;
};

/** The publisher moved the day: the open issue gets the new one, whatever else was written in it stays. */
async function moveIssue(known, finding, gitlab) {
	const before = toldWhen({ title: known.title, body: known.description });
	const now = whenOf(finding);
	await gitlab(`/issues/${known.iid}`, { title: known.title.replace(before, now), description: known.description.replaceAll(before, now) }, 'PUT');
	await gitlab(`/issues/${known.iid}/notes`, { body: `The publisher now gives another day: ${before.slice(3)} becomes ${now.slice(3)}.` });
	return `moved: #${known.iid} ${known.title.replace(before, now)}`;
}

/** Opens the issue of each named fact once; a closed one stays closed. */
async function tellIssues({ findings, far }, { gitlab, link, today }) {
	if (!findings.length) return [];
	const existing = await everyPage(gitlab, `/issues?labels=${LABEL}&scope=all`);
	const said = [];
	for (const finding of [...findings, ...far]) {
		const known = existing.find((issue) => issue.description?.includes(markOf(finding.fact)));
		if (known) {
			const before = toldWhen({ title: known.title, body: known.description });
			if (known.state === 'opened' && finding.ends && before && before !== whenOf(finding)) said.push(await moveIssue(known, finding, gitlab));
		} else if (findings.includes(finding)) {
			const { title, body } = told(finding, today, { link, after: ['', markOf(finding.fact), ...(finding.ends ? [whenMark(finding)] : [])] });
			const opened = await gitlab('/issues', { title, description: body, labels: LABEL });
			said.push(`opened: #${opened.iid} ${title}`);
		}
	}
	return said;
}

/** Closes the open merge requests of a fact that no longer tell its value, unless someone added a commit. */
async function closeOutdated(reference, wanted, requests, gitlab) {
	const said = [];
	const home = homeOf(reference);
	const isOutdated = ({ state, source_branch: branch }) => state === 'opened' && branch.startsWith(home) && !branch.slice(home.length).includes('/') && branch !== wanted;
	for (const request of requests.filter(isOutdated)) {
		const last = await gitlab(`/repository/commits/${encodeURIComponent(request.source_branch)}`);
		if (!OWN_MESSAGE.test(last.message)) {
			said.push(`left open, it holds other commits: !${request.iid} ${request.title}`);
			continue;
		}
		await gitlab(`/merge_requests/${request.iid}/notes`, { body: 'Closed: this is no longer the value to write here.' });
		await gitlab(`/merge_requests/${request.iid}`, { state_event: 'close' }, 'PUT');
		said.push(`closed: !${request.iid} ${request.title}`);
	}
	return said;
}

/** The files of a change, corrected; throws on a text that would not be written back as it was. */
const actionsOf = (change, files) =>
	[...new Set(change.places.map((place) => place.path))].map((path) => {
		const { text } = files.find((file) => file.path === path);
		if (text.includes('�')) throw new Error(`${path} is not UTF-8`);
		const content = edited(text, change.places.filter((place) => place.path === path).map((place) => place.edit));
		return { action: 'update', file_path: path, content: Buffer.from(content).toString('base64'), encoding: 'base64' };
	});

/** Opens the merge request of a change once; one announced for later is a draft until its day. */
async function propose(change, requests, { gitlab, vars, files, link, today }) {
	const branch = branchOf(change);
	const own = requests.filter((request) => request.source_branch === branch);
	const open = own.find((request) => request.state === 'opened');
	if (open?.draft && !change.announced) {
		const title = open.title.replace(DRAFT, '').replace(', in force from ', ', since ');
		await gitlab(`/merge_requests/${open.iid}`, { title }, 'PUT');
		return `ready: !${open.iid} ${title}`;
	}
	if (open) return null;
	const closed = own.find((request) => request.state === 'closed');
	if (closed) return `not proposed again, it was closed: !${closed.iid} ${closed.title}`;
	const waits = change.announced ? ['', `Announced, not in force yet: this stays a draft until ${change.from}. Do not merge it before that day.`] : [];
	const { title, body } = told(change, today, { link, request: 'merge request', after: waits });
	const base = vars.CI_DEFAULT_BRANCH;
	await gitlab('/repository/commits', { branch, start_branch: base, commit_message: messageOf(change), actions: actionsOf(change, files), force: true });
	const opened = await gitlab('/merge_requests', { source_branch: branch, target_branch: base, title: `${change.announced ? DRAFT : ''}${title}`, description: body, labels: LABEL, remove_source_branch: true });
	return `opened: !${opened.iid} ${title}`;
}

async function tellMergeRequests({ changes, read }, context) {
	const { gitlab, vars } = context;
	if (!read.length) return [];
	const { commit } = await gitlab(`/repository/branches/${encodeURIComponent(vars.CI_DEFAULT_BRANCH)}`);
	if (commit.id !== vars.CI_COMMIT_SHA) return changes.length ? [`no merge request: this job is not on the last commit of ${vars.CI_DEFAULT_BRANCH}`] : [];
	const requests = (await everyPage(gitlab, '/merge_requests?state=all&scope=all')).filter((request) => request.source_project_id === request.target_project_id);
	const said = [];
	for (const reference of read) {
		const change = changes.find((c) => c.fact === reference);
		said.push(...(await closeOutdated(reference, change && branchOf(change), requests, gitlab)));
		if (change) said.push(await propose(change, requests, context));
	}
	return said.filter(Boolean);
}

/** Runs the command and returns its exit code. */
export async function runGitlab(args, { version, vars = process.env, fetch: send = fetch, now = new Date(), out = (text) => process.stdout.write(text), err = (text) => process.stderr.write(text) }) {
	try {
		const asked = readOptions(args, OPTIONS);
		if (asked.help) {
			out(`${USAGE}\n`);
			return 0;
		}
		const isTelling = !asked['dry-run'] && (asked.issues || asked['merge-requests']);
		if (isTelling && !vars[TOKEN]) throw new Error(`${TOKEN} is empty: --issues and --merge-requests need a token, or use --dry-run`);
		const userAgent = `changedon-gitlab/${version}`;
		const found = await readRepository(asked, { fetch: send, now, userAgent });
		const result = resultOf(found);
		const today = now.toISOString().slice(0, 10);
		out(FORMATS.text(result));
		if (asked.report) writeReport(asked.report, FORMATS['gitlab-codequality'](result), asked.root);
		for (const error of result.errors) err(`warning: ${error}\n`);
		if (asked['dry-run']) out('Dry run: nothing is opened, closed or changed.\n');
		if (isTelling) {
			const context = { gitlab: gitlabFor(vars, send, userAgent), vars, files: found.files, link: linkIn(vars), today };
			const said = [...(asked['merge-requests'] ? await tellMergeRequests(found.marked, context) : []), ...(asked.issues ? await tellIssues(found.named, context) : [])];
			for (const line of said) out(`${line}\n`);
		}
		return exitCodeOf(asked, result);
	} catch (error) {
		err(`${error.message}\n`);
		return 2;
	}
}
