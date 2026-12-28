// Marked lists: files and answers of changedon.com written by hand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changesOfLists, isListMark, judgeList, judgeRates, listsIn } from './lists.mjs';
import { edited, pullOf } from './update.mjs';

const ROBOTS = { shape: '[\\w][\\w ./-]*?' };
const OFFICIAL = ['CCBot', 'ClaudeBot', 'GPTBot', 'Kangaroo Bot'];
const ROWS = {
	'ia-robots-liste': [['key'], [['__usage_ai-training'], ...OFFICIAL.map((o) => [o])]],
	'fr-jours-feries': [['date'], [['2026-12-25'], ['2027-01-01'], ['2027-03-29']]],
	'uk-jours-feries': [['division', 'date'], [['england-and-wales', '2027-01-01'], ['scotland', '2027-01-04']]],
	'ue-taux-tva-27-pays': [['Country code', 'Standard rate'], [['FR', '20'], ['EE', '24'], ['EL', '24'], ['FI', '25.5']]]
};
const options = {
	userAgent: 't',
	fetch: async (address) => {
		const rows = ROWS[new URL(address).searchParams.get('source')];
		return rows ? { ok: true, status: 200, json: async () => ({ result: { readable: true, columns: rows[0], rows: rows[1], proof: { page: 'proof' }, next_offset: null } }) } : { ok: false, status: 503, json: async () => ({}) };
	}
};
const brought = async (path, text) => {
	const found = await changesOfLists([{ path, text }], options);
	return { ...found, text: found.changes.length ? edited(text, found.changes[0].places.map((p) => p.edit)) : text };
};

test('a robots.txt gets the new agents at their place and loses the ones gone', async () => {
	const text = '# mine\n# changedon: ai-robots\nUser-agent: CCBot\nUser-agent: GPTBot\nUser-agent: OldBot\n# changedon: end\nDisallow: /\n';
	const found = await brought('robots.txt', text);
	assert.equal(found.text, '# mine\n# changedon: ai-robots\nUser-agent: CCBot\nUser-agent: ClaudeBot\nUser-agent: GPTBot\nUser-agent: Kangaroo Bot\n# changedon: end\nDisallow: /\n');
	assert.equal(found.changes[0].places[0].new, '2 added: ClaudeBot, Kangaroo Bot; 1 removed: OldBot');
	const pull = pullOf(found.changes[0], '2026-12-28');
	assert.equal(pull.title, 'ai-robots: 2 added, 1 removed');
	assert.match(pull.body, /`changedon: ai-robots`/);
	assert.doesNotMatch(pull.title + pull.body, new RegExp(found.changes[0].version));
	const again = await brought('robots.txt', found.text);
	assert.deepEqual([again.changes, again.right], [[], 1]);
});

test('quotes, commas, order and case stay as they are written', () => {
	assert.deepEqual(judgeList(["  'GPTBot',", "  'CCBot',", "  'ClaudeBot'"], OFFICIAL, ROBOTS).lines, ["  'GPTBot',", "  'CCBot',", "  'ClaudeBot',", "  'Kangaroo Bot'"]);
	assert.deepEqual(judgeList(['com', 'net'], ['COM', 'NET', 'ORG'], { shape: '[A-Za-z\\d-]+' }).lines, ['com', 'net', 'org']);
	assert.deepEqual(judgeList(['kangaroo bot', 'gptbot', 'claudebot', 'ccbot'], OFFICIAL, ROBOTS), { same: true });
});

test('a list that is not certain is left as it is', async () => {
	assert.match(judgeList(['User-agent: GPTBot', 'Disallow: /'], OFFICIAL, ROBOTS).reason, /one item per line/);
	assert.match(judgeList(['GPTBot|CCBot', 'ClaudeBot|CCBot'], OFFICIAL, ROBOTS).reason, /one item per line/);
	assert.match(judgeList(['GPTBot', 'a', 'b', 'c'], OFFICIAL, ROBOTS).reason, /3 of its 4 items/);
	const reasonOf = async (text) => (await brought('a.txt', text)).aside[0]?.reason;
	assert.match(await reasonOf('# changedon: ai-robots\nGPTBot\n'), /changedon: end/);
	assert.match(await reasonOf('# changedon: ai-robots\n# changedon: end\n'), /empty/);
	assert.deepEqual(['ai-robots', 'public-holidays-fr/2027', 'end', 'openai-ip-ranges', 'constructor'].map((reference) => isListMark({ reference, path: 'a.txt' })), [true, true, true, false, false]);
	assert.match(await reasonOf('# changedon: public-holidays-fr\n2027-01-01\n# changedon: end\n'), /a year is needed/);
	assert.match(await reasonOf('# changedon: public-holidays-fr/2050\n2050-01-01\n# changedon: end\n'), /no item/);
	assert.match(await reasonOf('# changedon: top-level-domains\ncom\n# changedon: end\n'), /could not be read: iana.*503/);
	assert.equal((await brought('README.md', '# changedon: ai-robots\nGPTBot\n# changedon: end\n')).read.length, 0);
	assert.deepEqual(listsIn('const text = "changedon: ai-robots";\n'), []);
});

test('the public holidays are those of the year asked, in the place asked', async () => {
	const fr = await brought('days.js', "const off = [\n\t// changedon: public-holidays-fr/2027\n\t'2027-01-01',\n\t'2027-04-01',\n\t// changedon: end\n];\n");
	assert.equal(fr.text, "const off = [\n\t// changedon: public-holidays-fr/2027\n\t'2027-01-01',\n\t'2027-03-29',\n\t// changedon: end\n];\n");
	const gb = await brought('days.py', '# changedon: public-holidays-england-and-wales/2027\n"2027-01-01",\n"2027-01-01",\n# changedon: end\n');
	assert.deepEqual([gb.changes, gb.right], [[], 1]);
});

test('what one line cannot show, or a word would copy, is left as it is', () => {
	for (const lines of [["'GPTBot'"], ['GPTBot: true,', 'CCBot: true,'], ['~*GPTBot 1;', '~*CCBot 1;'], ["'GPTBot', // OpenAI", "'CCBot', // OpenAI"]]) assert.ok(judgeList(lines, OFFICIAL, ROBOTS).reason, lines[0]);
	assert.deepEqual(judgeList(['allow 1.1.1.0/24;', 'allow 1.1.2.0/24;'], ['1.1.1.0/24', '1.1.2.0/24', '1.1.3.0/24'], { shape: '[\\d./]+', isBare: true }).added, ['1.1.3.0/24']);
	assert.deepEqual(judgeList(['- GPTBot', '- CCBot', '- ClaudeBot'], OFFICIAL, ROBOTS).lines.at(-1), '- Kangaroo Bot');
});

test('the same change keeps its name when the publisher moves something else, and line endings stay', async () => {
	const text = '# changedon: eu-standard-vat-rates\r\nFR: 20\r\nEE: 22.0\r\nEL: 24\r\n# changedon: end\r\n';
	const first = await brought('a.yaml', text);
	assert.equal(first.text, text.replace('22.0', '24.0'));
	const rates = ROWS['ue-taux-tva-27-pays'];
	ROWS['ue-taux-tva-27-pays'] = [rates[0], [['FI', '26'], ...rates[1].slice(0, 3).reverse()]];
	const second = await brought('a.yaml', text);
	ROWS['ue-taux-tva-27-pays'] = rates;
	assert.equal(second.changes[0].value, first.changes[0].value);
});

test('a very long line costs nothing', async () => {
	const start = Date.now();
	await brought('a.txt', `#${' '.repeat(200_000)}x\n# changedon: ai-robots\n${' '.repeat(200_000)}\nGPTBot\n# changedon: end\n`);
	assert.ok(Date.now() - start < 500);
});

test('a VAT rate is corrected where it stands, and no country comes or goes', () => {
	const official = new Map([['FR', '20'], ['EE', '24'], ['EL', '24'], ['FI', '25.5']]);
	assert.deepEqual(judgeRates(['  FR: 20,', '  EE: 22,', '  GR: 24.0,'], official), { lines: ['  FR: 20,', '  EE: 24,', '  GR: 24.0,'], gap: 2 / 22, changed: ['EE 22 to 24'] });
	assert.deepEqual(judgeRates(["'FR' => 20.0,"], official), { same: true });
	assert.match(judgeRates(['FR: 0.20', 'EE: 0.24'], official).reason, /another unit/);
	assert.match(judgeRates(['FR: 20', 'CH: 8.1'], official).reason, /no rate for CH/);
	assert.match(judgeRates(['FR: 20, EE: 24'], official).reason, /one country code/);
});

test('a list of one address family stays in it, and one that holds both gets both', async () => {
	const rows = { 'google-googlebot-plages-ip': [['ipv4Prefix', 'ipv6Prefix'], [['192.0.2.0/27', ''], ['192.0.2.32/27', ''], ['192.0.2.64/27', ''], ['', '2001:db8::/64'], ['', '2001:db8:1::/64']]] };
	Object.assign(ROWS, rows);
	const four = await brought('a.txt', '# changedon: googlebot-ip-ranges\n192.0.2.0/27\n192.0.2.32/27\n# changedon: end\n');
	assert.equal(four.text, '# changedon: googlebot-ip-ranges\n192.0.2.0/27\n192.0.2.32/27\n192.0.2.64/27\n# changedon: end\n');
	const both = await brought('a.txt', '# changedon: googlebot-ip-ranges\n192.0.2.0/27\n2001:db8::/64\n# changedon: end\n');
	assert.match(both.text, /2001:db8:1::\/64/);
	assert.match(both.text, /192\.0\.2\.64/);
});
