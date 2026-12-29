// Reads the pages of this repository: their anchors, their links, their code blocks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
<<<<<<< HEAD
const KEEP = ['README', 'ai-crawlers', 'ai-models', 'brazilian-tax-amounts', 'central-bank-rates', 'german-tax-amounts', 'italian-tax-amounts', 'minimum-wage', 'public-holidays', 'uk-tax-amounts', 'us-tax-amounts', 'vat-rates'].map((page) => `docs/keep/${page}.md`);
export const DOCS = ['README.md', 'docs/action.md', 'docs/use-cases.md', 'docs/mcp.md', 'docs/api.md', 'docs/badge.md', 'docs/mark-a-value.md', 'docs/mark-a-list.md', 'docs/follow-a-register.md', 'docs/automatic-merge.md', 'docs/other-ci.md', ...KEEP];
=======
const KEEP = ['README', 'ai-crawlers', 'ai-models', 'brazilian-tax-amounts', 'central-bank-rates', 'german-tax-amounts', 'italian-tax-amounts', 'minimum-wage', 'public-holidays', 'us-tax-amounts', 'vat-rates'].map((page) => `docs/keep/${page}.md`);
export const DOCS = ['README.md', 'docs/action.md', 'docs/use-cases.md', 'docs/mcp.md', 'docs/coding-agents.md', 'docs/api.md', 'docs/badge.md', 'docs/mark-a-value.md', 'docs/mark-a-list.md', 'docs/follow-a-register.md', 'docs/automatic-merge.md', 'docs/other-ci.md', ...KEEP];
>>>>>>> origin/main

export const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const withoutCode = (text) => text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```/gm, '');

const slug = (heading) =>
	heading
		.split('<')[0]
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N} _-]/gu, '')
		.replace(/ /g, '-');

/** The anchors GitHub gives a page: one per heading, and the ids written by hand. */
export function anchors(text) {
	const page = withoutCode(text);
	return new Set([...[...page.matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1])), ...[...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])]);
}

/** The targets of the links and images of a page, addresses of this repository on GitHub made relative to its root. */
export function links(text) {
	const page = withoutCode(text).replace(/`[^`\n]*`/g, '');
	const targets = [...page.matchAll(/\]\(([^)\s]+)\)/g), ...page.matchAll(/ (?:src|srcset|href)="([^"]+)"/g), ...page.matchAll(/(https:\/\/github\.com\/changedon\/changedon#[\w-]+)/g)].map((m) => m[1]);
	return targets.map((t) => t.replace(/^https:\/\/github\.com\/changedon\/changedon(?:\/blob\/main\/|(?=#))/, '/'));
}

/** The code blocks of a page in one language, without the indentation of a list. */
export function blocks(text, language) {
	return [...text.matchAll(new RegExp(`^([ \\t]*)\`\`\`${language}\\n([\\s\\S]*?)^[ \\t]*\`\`\``, 'gm'))].map(([, indent, body]) => body.replace(new RegExp(`^${indent}`, 'gm'), ''));
}
