// Tells which release cycles a written version allows, and the day their support ends. Pure functions.

const numbersOf = (version) => /^v?(\d+(?:\.\d+)*)(?:\.[x*])?$/.exec(version.trim())?.[1].split('.').map(Number) ?? null;

function compare(a, b) {
	for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
		if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
	}
	return 0;
}

const after = (numbers) => [...numbers.slice(0, -1), numbers.at(-1) + 1];

/** The versions "13.4" covers when it is a tag or a prefix: from 13.4 up to 13.5, excluded. */
export function prefixRange(version) {
	const numbers = numbersOf(version);
	return numbers && { from: numbers, to: after(numbers) };
}

const caret = (numbers) => ({ from: numbers, to: [numbers[0] + 1] });
const tilde = (numbers) => ({ from: numbers, to: after(numbers.length > 1 ? numbers.slice(0, 2) : numbers) });
const compatible = (numbers) => (numbers.length > 1 ? { from: numbers, to: after(numbers.slice(0, -1)) } : null);
const OPERATORS = { '^': caret, '~': tilde, '~>': compatible, '~=': compatible, '==': (n) => ({ from: n, to: after(n) }), '=': (n) => ({ from: n, to: after(n) }) };

/** The versions a manifest allows, or null when it leaves the end open, names several ranges, or is not understood. */
export function rangeOf(written) {
	const parts = written.trim().replace(/(>=|<=|<|>|==|~=|~>|\^|~|=)\s+/g, '$1').split(/\s*,\s*|\s+/).filter(Boolean);
	const read = parts.map((part) => /^(>=|<=|<|>|==|~=|~>|\^|~|=)?(.*)$/.exec(part)).map(([, operator = '', version]) => ({ operator, numbers: numbersOf(version) }));
	if (!read.length || read.some((p) => !p.numbers)) return null;
	const floor = read.find((p) => p.operator === '>=');
	const ceiling = read.find((p) => p.operator === '<');
	if (read.length === 2 && floor && ceiling && compare(floor.numbers, ceiling.numbers) < 0) return { from: floor.numbers, to: ceiling.numbers };
	const [{ operator, numbers }] = read;
	if (read.length > 1) return null;
	return operator ? (OPERATORS[operator]?.(numbers) ?? null) : prefixRange(parts[0]);
}

/**
 * The cycles of a product a range allows. `cycles` maps a cycle to its last day, or null when none is published.
 * A cycle that covers the whole range gives its day; otherwise the last day is given only when it has passed, since a later release may join the range.
 */
export function endOf(range, cycles, today) {
	const allowed = [...cycles].map(([cycle, date]) => ({ cycle, date, numbers: numbersOf(cycle) })).filter(({ numbers }) => numbers && compare(numbers, range.to) < 0 && compare(after(numbers), range.from) > 0);
	if (!allowed.length || allowed.some(({ date }) => !date)) return null;
	const last = allowed.reduce((a, b) => (a.date >= b.date ? a : b));
	const mayGrow = allowed.length > 1 || compare(after(allowed[0].numbers), range.to) < 0;
	if (mayGrow && last.date >= today) return null;
	return { cycles: allowed.map((a) => a.cycle).sort((a, b) => compare(numbersOf(a), numbersOf(b))), date: last.date };
}
