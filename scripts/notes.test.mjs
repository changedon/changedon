import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../action/watch.mjs';
import { read } from './docs.mjs';
import { versionsOf } from './notes.mjs';

const entries = versionsOf(read('CHANGELOG.md'));

test('the version the action says it is has its dated entry, the newest one', () => {
	const [first] = entries.filter(({ day }) => day);
	assert.equal(first.version, VERSION);
	assert.match(first.day, /^\d{4}-\d{2}-\d{2}$/);
	assert.ok(first.notes.length > 100);
});

test('only what is not released has no day, and it comes first', () => {
	assert.deepEqual(entries.flatMap(({ version, day }, i) => (day || (version === 'Unreleased' && i === 0) ? [] : [version])), []);
});

test('the notes stop at the next version, without the line that closes the page', () => {
	const [a, b] = versionsOf('# C\n\n## 1.0.1 - 2026-01-02\n\n- b\n\n## 1.0.0 - 2026-01-01\n\n- a\n\nEarlier versions: x\n');
	assert.deepEqual([a.notes, b.notes], ['- b', '- a']);
});
