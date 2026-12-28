// Finds the frameworks a repository declares in its manifests. Pure functions: no file, no network.
import { prefixRange, rangeOf } from './versions.mjs';

const nameOf = (path) => path.split('/').at(-1);

const REQUIREMENTS = /(^|\/)(requirements[^/]*|requirements\/[^/]+)\.txt$/i;

/** Tells whether a file is a manifest of a framework. */
export const isManifest = (path) => REQUIREMENTS.test(path) || /^(Gemfile|pom\.xml|build\.gradle(\.kts)?|[^/]+\.csproj|Directory\.Build\.props)$/i.test(nameOf(path));

const LINE_MAX = 500;
/** An XML text without its comments, each line kept at its number. */
const withoutComments = (text) => text.replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) => comment.replace(/[^\n]/g, ''));

const perLine = (text, product, pattern, range = rangeOf) => text.split('\n').flatMap((line, index) => {
	const written = line.length > LINE_MAX || /^\s*(#|\/\/)/.test(line) ? null : pattern.exec(line)?.[1];
	const allowed = written && range(written);
	return allowed ? [{ product, range: allowed, line: index + 1 }] : [];
});

function jsonDependency(text, section, name, product) {
	let written;
	try {
		written = JSON.parse(text)[section]?.[name];
	} catch {
		return [];
	}
	const range = typeof written === 'string' && rangeOf(written);
	if (!range) return [];
	const lines = text.split('\n');
	const from = lines.findIndex((line) => line.includes(`"${section}"`));
	return [{ product, range, line: lines.findIndex((line, i) => i >= from && line.includes(`"${name}"`)) + 1 }];
}

function springBoot(text) {
	const lines = withoutComments(text).split('\n').map((line) => (line.length > LINE_MAX ? '' : line));
	const from = lines.findIndex((line) => line.includes('<parent>'));
	const to = lines.findIndex((line, i) => i >= from && line.includes('</parent>'));
	if (from < 0 || !lines.slice(from, to + 1).some((line) => line.includes('<artifactId>spring-boot-starter-parent</artifactId>'))) return [];
	const at = lines.findIndex((line, i) => i >= from && i <= to && line.includes('<version>'));
	const range = at >= 0 && rangeOf(/<version>\s*([\d.]+?)(?:\.RELEASE)?\s*<\/version>/.exec(lines[at])?.[1] ?? '');
	return range ? [{ product: 'spring-boot', range, line: at + 1 }] : [];
}

const DOTNET = /<TargetFramework>\s*net(?:coreapp)?(\d+\.\d+)(?:-[\w.]+)?\s*<\/TargetFramework>/;
// .NET cycles are 3.1, then 5, 6, 8: the minor of net8.0 is always 0.
const dotnetRange = (version) => prefixRange(Number(version.split('.')[0]) >= 5 ? version.split('.')[0] : version);

const READERS = [
	[REQUIREMENTS, (text) => perLine(text, 'django', /^\s*django\s*(?:\[[^\]]*\])?\s*([=~<>][^;#]*?)\s*(?:[;#].*)?$/i)],
	[/(^|\/)pyproject\.toml$/, (text) => [...perLine(text, 'django', /^\s*["']django\s*(?:\[[^\]]*\])?\s*([=~<>][^;"']*)["']\s*,?\s*(?:#.*)?$/i), ...perLine(text, 'django', /^\s*django\s*=\s*(?:\{\s*version\s*=\s*)?["']([^"']+)["']/i)]],
	[/(^|\/)Gemfile$/, (text) => perLine(text, 'rails', /^\s*gem\s+['"]rails['"]\s*,\s*['"]([^'"]+)['"]\s*(?:#.*)?$/)],
	[/(^|\/)package\.json$/, (text) => jsonDependency(text, 'dependencies', '@angular/core', 'angular')],
	[/(^|\/)composer\.json$/, (text) => jsonDependency(text, 'require', 'laravel/framework', 'laravel')],
	[/(^|\/)pom\.xml$/, springBoot],
	[/(^|\/)build\.gradle(\.kts)?$/, (text) => perLine(text, 'spring-boot', /^\s*id\s*\(?\s*['"]org\.springframework\.boot['"]\s*\)?\s*version\s*\(?\s*['"]([\d.]+?)(?:\.RELEASE)?['"]/)],
	[/\.csproj$|(^|\/)Directory\.Build\.props$/i, (text) => perLine(withoutComments(text), 'dotnet', DOTNET, dotnetRange)]
];

/** The frameworks a manifest declares, each with the versions it allows and its line. */
export function frameworksIn(path, text) {
	const read = READERS.find(([name]) => name.test(path))?.[1];
	return read ? read(text).map((found) => ({ ...found, path })) : [];
}
