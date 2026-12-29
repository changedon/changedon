// The dated versions of web APIs, one form per line of the test, with what looks like one and is not.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apisIn } from '../client/src/check/apis.mjs';
import { runtimeDates } from '../client/src/check/calendar.mjs';
import { isRead } from '../client/src/check/references.mjs';

const read = (...lines) => apisIn('src/a.ts', lines.join('\n')).map((f) => `${f.product} ${f.cycle}:${f.line}`);

test('the version of the GitHub REST API is read in every way a header is written', () => {
	for (const line of ['  "X-GitHub-Api-Version": "2022-11-28",', '  -H "X-GitHub-Api-Version: 2022-11-28" \\', 'req.Header.Set("X-GitHub-Api-Version", "2022-11-28")', "$h['X-GitHub-Api-Version'] = '2022-11-28';", "'X-GitHub-Api-Version' => '2022-11-28'", "const GITHUB_API_VERSION = '2022-11-28';"]) {
		assert.deepEqual(read(line), ['github-rest-api 2022-11-28:1'], line);
	}
});

test('the version of the Google Ads API is read in an address, an import, a namespace and a client', () => {
	for (const line of ['fetch(`https://googleads.googleapis.com/v23/customers/${id}`)', 'from google.ads.googleads.v23.services.types import x', 'use Google\\Ads\\GoogleAds\\V23\\Services\\X;', 'using Google.Ads.GoogleAds.V23.Services;', 'GOOGLE_ADS_API_VERSION=v23', "client = GoogleAdsClient.load_from_env(version='v23')"]) {
		assert.deepEqual(read(line), ['google-ads-api v23:1'], line);
	}
});

test('a comment, a variable and another API say nothing', () => {
	assert.deepEqual(read('// "X-GitHub-Api-Version": "2022-11-28"', '"X-GitHub-Api-Version": VERSION', '"Stripe-Version": "2022-11-28"', 'https://www.googleapis.com/v23/x', 'https://googleads.googleapis.com/${VERSION}/x'), []);
});

test('a Google Ads version ends in the month its publisher gives, counted to its last day', async () => {
	const result = { readable: true, columns: ['API version', 'Sunset date'], rows: [['v23', 'February 2027'], ['v23.1', 'February 2027'], ['v26 (Latest)', 'November 2027'], ['v9', 'TBD'], ['Upcoming versions', 'Upcoming versions']], proof: { page: 'p' }, next_offset: null };
	const dates = await runtimeDates('google-ads-api', { fetch: async () => new Response(JSON.stringify({ result })) });
	assert.deepEqual([...dates].map(([cycle, d]) => [cycle, d.date, d.period]), [['v23', '2027-02-28', { from: '2027-02', precision: 'month' }], ['v26', '2027-11-30', { from: '2027-11', precision: 'month' }]]);
});

test('the files of a client library, kept in a folder per version, say nothing', () => {
	const line = 'from google.ads.googleads.v23 import gapic_version';
	assert.deepEqual(apisIn('google/ads/googleads/v23/__init__.py', line), []);
	assert.equal(apisIn('src/ads.py', line).length, 1);
	assert.equal(isRead('functions/ads/accounts.test-fixture.json'), false);
});
