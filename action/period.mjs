// A date as precise as its publisher: a day, or a month, a quarter or a year when no day is given.
// A period is counted to its last day, and told as a period, never as a day.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-Q1" is "Q1 2027", "2027-10" is "October 2027"; a day or a year stays as it is. */
export function inWords(date) {
	const [, year, quarter, month] = /^(\d{4})-(?:Q([1-4])|(\d{2}))$/.exec(date) ?? [];
	if (quarter) return `Q${quarter} ${year}`;
	return month ? `${MONTHS[Number(month) - 1]} ${year}` : date;
}

/** "on 2027-10-05", or "in October 2027" when the publisher gives no day. */
export const whenOf = ({ from, precision }) => (precision ? `in ${inWords(from)}` : `on ${from}`);

/** The day to count to, and the period of the publisher when it gives no day. `period` comes from changedon.com. */
export function dateOf(day, period) {
	return period ? { date: period.last_day, period: { from: period.period, precision: period.precision } } : { date: day, period: null };
}
