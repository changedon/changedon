import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateOf, inWords, whenOf } from './period.mjs';

test('a date is told as precisely as its publisher gives it, never more', () => {
	assert.deepEqual(['2027-Q1', '2027-10', '2027', '2027-10-05'].map(inWords), ['Q1 2027', 'October 2027', '2027', '2027-10-05']);
	assert.deepEqual([whenOf({ from: '2027-10', precision: 'month' }), whenOf({ from: '2027-10-05' })], ['in October 2027', 'on 2027-10-05']);
	assert.deepEqual(dateOf('2027-01-01', { precision: 'quarter', period: '2027-Q1', last_day: '2027-03-31' }), { date: '2027-03-31', period: { from: '2027-Q1', precision: 'quarter' } });
	assert.deepEqual(dateOf('2027-01-01', undefined), { date: '2027-01-01', period: null });
});
