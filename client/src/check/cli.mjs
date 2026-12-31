// The command "changedon check": reads a local repository, writes what it found as text, JSON, SARIF or a GitLab report.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { skippedLine } from './files.mjs';
import { summaryOf, titleOf, told } from './finding.mjs';
import { qualityOf } from './quality.mjs';
import { check, withinOf } from './repository.mjs';
import { sarifOf } from './sarif.mjs';

export const USAGE = `changedon check [folder] [options]

Reads the tracked files of a git repository and tells which public facts written in them changed, or will:
AI models and versions near their end, and the values and lists marked "changedon: <reference>".
Nothing is written in the repository and no code hosting platform is called.

  --format <name>      text (default), json, sarif, gitlab-codequality or markdown
  --output <file>      write there instead of the standard output
  --within <days>      how many days ahead to look for an end, 0 to 730 (default 180)
  --ignore <path>      a folder, a file or a pattern with * and ** not to read; may be repeated
  --fail-on-finding    exit with code 1 when there is something to tell
  --fail-on-error      exit with code 1 when changedon.com could not be read

Exit code: 0, unless one of the two options above says otherwise; 2 for a wrong option or no git repository.
What --format json prints: https://github.com/changedon/changedon/blob/main/docs/coding-agents.md`;

/** The options every command that reads a repository takes. */
export const READ_OPTIONS = {
	within: { type: 'string', default: '' },
	ignore: { type: 'string', multiple: true, default: [] },
	'fail-on-finding': { type: 'boolean', default: false },
	'fail-on-error': { type: 'boolean', default: false },
	help: { type: 'boolean', short: 'h', default: false }
};
const OPTIONS = { ...READ_OPTIONS, format: { type: 'string', default: 'text' }, output: { type: 'string' } };

const plain = (text) => text.replaceAll('`', '');

function textOf({ findings, aside, right, filesRead, within, errors }) {
	const lines = findings.flatMap((f) => [titleOf(f), ...f.places.map((p) => `  ${p.path}:${p.line}`), `  ${f.publisher}, ${f.page}`, '']);
	if (!findings.length && !errors.length) lines.push(`Nothing to tell: ${filesRead} files read, no fact found that changed or ends in the next ${within} days.`);
	if (right) lines.push(`Marked and up to date: ${right}.`);
	for (const a of aside) lines.push(`Left as it is: ${a.fact}, ${a.path}:${a.line}: ${a.reason}`);
	return plain(`${lines.join('\n').trimEnd()}\n`);
}

/** The form of the JSON output: a key is added without changing it, and none is removed or renamed under the same number. */
export const JSON_FORMAT = 1;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

export const FORMATS = {
	text: textOf,
	markdown: (result) => `${result.findings.length || !result.errors.length ? summaryOf(result) : ''}${result.errors.map((e) => `\nNot read: ${e}\n`).join('')}`,
	json: (result, { today }) => json({ format: JSON_FORMAT, ...result, findings: result.findings.map((f) => ({ ...f, ...told(f, today) })) }),
	sarif: (result, { version }) => json(sarifOf(result, version)),
	'gitlab-codequality': (result) => json(qualityOf(result))
};

/** The options and the folder of a command line; throws on what it does not know. */
export function readOptions(args, options) {
	const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
	if (positionals.length > 1) throw new Error('one folder at most');
	return { ...values, root: path.resolve(positionals[0] ?? '.'), within: withinOf(values.within) };
}

function readArguments(args) {
	const values = readOptions(args, OPTIONS);
	if (!Object.hasOwn(FORMATS, values.format)) throw new Error(`format must be one of ${Object.keys(FORMATS).join(', ')}`);
	return values;
}

/** 1 when an option asks to fail on what happened, 0 otherwise. */
export const exitCodeOf = (asked, { findings, errors }) => ((asked['fail-on-finding'] && findings.length) || (asked['fail-on-error'] && errors.length) ? 1 : 0);

/** Writes a report; a link the repository holds under that name could lead anywhere, so it is refused. */
export function writeReport(file, text, root) {
	const full = path.resolve(file);
	if (full.startsWith(`${root}${path.sep}`) && fs.lstatSync(full, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${file} is a symbolic link: the report is not written`);
	fs.writeFileSync(full, text);
}

/** Runs the command and returns its exit code. Findings go to `out`, what went wrong to `err`. */
export async function runCheck(args, { version, fetch: send = fetch, now = new Date(), out = (text) => process.stdout.write(text), err = (text) => process.stderr.write(text) }) {
	try {
		const asked = readArguments(args);
		if (asked.help) {
			out(`${USAGE}\n`);
			return 0;
		}
		const result = await check(asked, { fetch: send, now, userAgent: `changedon-check/${version}` });
		for (const error of result.errors) err(`warning: ${error}\n`);
		const notRead = skippedLine(result.skipped);
		if (notRead) err(`${notRead}\n`);
		const written = FORMATS[asked.format](result, { version, today: now.toISOString().slice(0, 10) });
		if (asked.output) writeReport(asked.output, written, asked.root);
		else out(written);
		return exitCodeOf(asked, result);
	} catch (error) {
		err(`${error.message}\n`);
		return 2;
	}
}
