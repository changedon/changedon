// The tracked files of a repository. They are read here, and none of their text leaves the machine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isRead } from './references.mjs';

const BYTES_MAX = 1_000_000;
/** A folder that holds more JSON files than this, directly, holds generated data: maps, records, one file per town. */
export const DATA_FILES_MAX = 500;
const HEAD_BYTES = 8000;
const MARK = 'changedon:';

/** Why a tracked file is not read, as it is told. */
export const SKIPPED = { large: 'over 1 MB', binary: 'binary', data: `data, in a folder of more than ${DATA_FILES_MAX} JSON files` };

/** The options of every git call: the folder may belong to another user, and its configuration never starts a program. */
export const safeGit = (root) => ['-c', `safe.directory=${root}`, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];

/** A test for one ignored path: a folder, a file, or a pattern with * and **. */
export function ignored(pattern) {
	const clean = pattern.replace(/^\.?\//, '').replace(/\/$/, '');
	const source = clean.split(/(\*\*\/|\*\*|\*)/).map((part) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' })[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('');
	const expression = new RegExp(`^${source}(/.*)?$`);
	return (file) => expression.test(file);
}

/** The name of every tracked file. */
export function trackedNames(root) {
	try {
		return execFileSync('git', [...safeGit(root), 'ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);
	} catch {
		throw new Error(`${root} is not a git repository: nothing to read`);
	}
}

/** The commit checked out, or null before the first one. */
export function headOf(root) {
	try {
		return execFileSync('git', [...safeGit(root), 'rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
	} catch {
		return null;
	}
}

const folderOf = (name) => name.slice(0, name.lastIndexOf('/') + 1);
const isJson = (name) => /\.json$/i.test(name);

/** The folders of generated data. */
function dataFolders(names) {
	const counts = new Map();
	for (const name of names) if (isJson(name)) counts.set(folderOf(name), (counts.get(folderOf(name)) ?? 0) + 1);
	return new Set([...counts].filter(([, count]) => count > DATA_FILES_MAX).map(([folder]) => folder));
}

/** The first bytes of a file. */
function headOfFile(full) {
	const file = fs.openSync(full, 'r');
	try {
		const head = Buffer.alloc(HEAD_BYTES);
		return head.subarray(0, fs.readSync(file, head, 0, HEAD_BYTES, 0));
	} finally {
		fs.closeSync(file);
	}
}

/** The reason not to read a file, or null. A mark is a request to be read: a file of data that holds one is. */
function reasonToSkip(name, full, size, data) {
	if (size > BYTES_MAX) return SKIPPED.large;
	if (headOfFile(full).includes(0)) return SKIPPED.binary;
	return isJson(name) && data.has(folderOf(name)) && !fs.readFileSync(full).includes(MARK) ? SKIPPED.data : null;
}

/**
 * The tracked files the scan reads. `text` is read from the disk each time it is asked and kept by nobody: a repository
 * of a gigabyte held whole ran out of memory (2026-12-31). `skipped` receives the path of each file left out, with the reason.
 */
export function trackedFiles(root, ignore = [], isWanted = isRead, skipped = new Map()) {
	const ignoring = ignore.map(ignored);
	const names = trackedNames(root);
	const data = dataFolders(names);
	const files = [];
	for (const name of names.filter((n) => isWanted(n) && !ignoring.some((skip) => skip(n)))) {
		const full = path.join(root, name);
		const stat = fs.lstatSync(full, { throwIfNoEntry: false });
		if (!stat?.isFile()) continue;
		const reason = reasonToSkip(name, full, stat.size, data);
		if (reason) skipped.set(name, reason);
		else files.push({ path: name, get text() { return fs.readFileSync(full, 'utf8'); } });
	}
	return files;
}

/** How many files were left out, by reason: `[{ reason, files }]`, the most frequent first. */
export function skippedCounts(skipped) {
	const counts = new Map();
	for (const reason of skipped.values()) counts.set(reason, (counts.get(reason) ?? 0) + 1);
	return [...counts].map(([reason, files]) => ({ reason, files })).sort((a, b) => b.files - a.files);
}

/** What was left out, in one line; empty when every file was read. */
export const skippedLine = (counts) => (counts.length ? `Not read: ${counts.map(({ reason, files }) => `${files} ${files === 1 ? 'file' : 'files'} (${reason})`).join(', ')}.` : '');
