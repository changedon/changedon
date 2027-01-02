// Reads a value again, right before it is written: only one that changedon.com calls confirmed, or read twice at its single official source, goes into a file.
import { ask } from '../client/src/check/calendar.mjs';
import { canonical } from '../client/src/check/values.mjs';

/** What `state` must say for a value to be written; pending, read_once and relayed never are. */
const WRITABLE = new Set(['confirmed', 'single_source']);
const isValue = (fact) => !fact.includes('/');

const UNREACHED = 'not written: changedon.com could not be read again';
/** Whether a doubt is only that changedon.com did not answer: the next run may have none. */
export const isUnreached = (doubt) => Boolean(doubt?.startsWith(UNREACHED));

/** Why a change is not to be written now, or null. A day to come has its own rules; a value is asked again, not remembered. */
export async function doubtOf({ fact, new: wanted, from, announced }, { fetch: send, userAgent, today }) {
	if (!isValue(fact)) return null;
	let result;
	try {
		result = await ask('check_reference_value', { reference: fact, date: today }, { fetch: send, userAgent });
	} catch (error) {
		return `${UNREACHED} (${error.message})`;
	}
	if (!WRITABLE.has(result.state)) return `not written: ${result.state ? `changedon.com says "${result.state}" of this value` : 'changedon.com does not say how this value was checked'}`;
	const read = announced ? result.next : result;
	if (canonical(read?.value) !== canonical(wanted) || (announced && read.from !== from)) return 'not written: changedon.com gave another value when asked again';
	return null;
}
