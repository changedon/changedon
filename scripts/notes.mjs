// Prints the notes of a version of the action, taken from CHANGELOG.md.
// Usage: node scripts/notes.mjs 1.0.4 | gh release create v1.0.4 --title v1.0.4 --notes-file -
import { fileURLToPath } from 'node:url';
import { read } from './docs.mjs';

/** The versions of a changelog, newest first: { version, day, notes }. */
export function versionsOf(changelog) {
	return changelog
		.split(/^## /m)
		.slice(1)
		.map((part) => {
			const [, version, day = null, notes] = /^(\S+)(?: - (\S+))?\n([\s\S]*)$/.exec(part);
			return { version, day, notes: notes.replace(/\nEarlier versions: .*\n*$/, '').trim() };
		});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const entry = versionsOf(read('CHANGELOG.md')).find(({ version, day }) => version === process.argv[2] && day);
	if (!entry) throw new Error(`CHANGELOG.md has no dated entry for ${process.argv[2]}`);
	console.log(entry.notes);
}
