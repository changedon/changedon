// The findings as a GitLab Code Quality report: a JSON array, one entry per place.
import { createHash } from 'node:crypto';
import { titleOf } from './finding.mjs';

/** One entry per place; the fingerprint holds the change, so that a new day or a new value is a new entry. */
export const qualityOf = ({ findings }) =>
	findings.flatMap((finding) =>
		finding.places.map(({ path, line, old = '' }) => ({
			description: `${titleOf(finding)} (${finding.publisher}). ${finding.page}`,
			check_name: 'changedon',
			fingerprint: createHash('sha256').update(JSON.stringify([finding.fact, finding.new, finding.from, path, old])).digest('hex'),
			severity: finding.announced ? 'info' : 'minor',
			location: { path, lines: { begin: line } }
		}))
	);
