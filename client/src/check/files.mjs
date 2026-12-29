// The tracked files of a repository. They are read here, and none of their text leaves the machine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isRead } from './references.mjs';

const BYTES_MAX = 1_000_000;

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

/** The tracked files the scan reads, with their text. */
export function trackedFiles(root, ignore = [], isWanted = isRead) {
	const skipped = ignore.map(ignored);
	const files = [];
	for (const name of trackedNames(root).filter((n) => isWanted(n) && !skipped.some((skip) => skip(n)))) {
		const full = path.join(root, name);
		const stat = fs.lstatSync(full, { throwIfNoEntry: false });
		if (stat?.isFile() && stat.size <= BYTES_MAX) files.push({ path: name, text: fs.readFileSync(full, 'utf8') });
	}
	return files;
}
