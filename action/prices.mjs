// Reads on changedon.com the published prices of AI models that rose lately. A request names a public list, never something found in the repository.
import { ask, rowsOf } from './calendar.mjs';

const CATALOGUE = 'ia-modeles-models-dev';
const SECOND_LIST = 'ia-prix-modeles-litellm';
const PUBLISHERS = {
	openai: { host: 'openai', seller: 'the OpenAI API' },
	anthropic: { host: 'claude', seller: 'the Claude API' },
	google: { host: 'gemini-api', seller: 'the Gemini API' }
};
const RECENT_DAYS = 30;
const DAY_MS = 86_400_000;
const SIDES = { input: ['cost.input', 'input_cost_per_token'], output: ['cost.output', 'output_cost_per_token'] };

const amount = (written) => (/^\d+(\.\d+)?(e-?\d+)?$/i.test(written ?? '') ? Number(written) : null);

/** The sides of a price that changed, in US dollars per million tokens; null when one of them is not a number. */
function movesOf(changed) {
	const moves = Object.entries(SIDES).filter(([, [column]]) => changed?.[column]).map(([side, [column]]) => ({ side, before: amount(changed[column].before), after: amount(changed[column].after) }));
	return moves.length && moves.every((m) => m.before > 0 && m.after !== null) ? moves : null;
}

async function changedPrices(provider, from, options) {
	const changes = [];
	let offset = 0;
	while (offset !== null) {
		const page = await ask('search_changes', { source: CATALOGUE, query: provider, from, limit: 100, offset }, options);
		const own = (page.rows ?? []).filter((r) => r.change === 'modified' && r.key?.provider === provider);
		changes.push(...own.map((r) => ({ id: r.key.key, date: r.date, page: r.url ?? r.page, moves: movesOf(r.changed) })));
		offset = page.next_offset ?? null;
	}
	return changes.filter((c) => c.moves);
}

/** Whether the second list gives the same new price, which it writes per token. */
function confirmed(moves, row) {
	return Boolean(row) && moves.every(({ side, after }) => {
		const perToken = amount(row[SIDES[side][1]]);
		return perToken !== null && Math.abs(perToken * 1e6 - after) < 1e-6;
	});
}

const elementOf = ({ id, date, page, moves }, provider, { host, seller }) => ({ key: `price/${provider}/${id}/${date}`, kind: 'price', name: id, where: seller, date, moves, replacement: null, page, proof: null, host });

/** The models that cost more since one of the last days, by identifier, when a second list gives the same new price. */
export async function priceRises(today, options) {
	const from = new Date(Date.parse(today) - RECENT_DAYS * DAY_MS).toISOString().slice(0, 10);
	const latest = new Map();
	for (const [provider, publisher] of Object.entries(PUBLISHERS)) {
		const changes = await changedPrices(provider, from, options);
		for (const change of changes.sort((a, b) => a.date.localeCompare(b.date))) latest.set(change.id, elementOf(change, provider, publisher));
	}
	const rises = new Map();
	for (const [id, element] of latest) {
		if (!element.moves.some((m) => m.after > m.before)) continue;
		const { rows } = await rowsOf(SECOND_LIST, options, { column: 'key', value: id });
		if (confirmed(element.moves, rows.find((r) => r.key === id))) rises.set(id, element);
	}
	return rises;
}

const percent = ({ before, after }) => `${after >= before ? '+' : ''}${Math.round((after / before - 1) * 100)}%`;

/** The changed sides in words: "input $0.2 to $0.4 per million tokens (+100%)". */
export const movesInWords = (moves) => moves.map((m) => `${m.side} $${m.before} to $${m.after} per million tokens (${percent(m)})`).join(', ');
