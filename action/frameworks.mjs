// Finds the frameworks a repository declares in its manifests. Pure functions: no file, no network.
import { prefixRange, rangeOf } from './versions.mjs';

const nameOf = (path) => path.split('/').at(-1);

const REQUIREMENTS = /(^|\/)(requirements[^/]*|requirements\/[^/]+)\.txt$/i;

/** Tells whether a file is a manifest of a framework. */
export const isManifest = (path) => REQUIREMENTS.test(path) || /^(Gemfile|pom\.xml|build\.gradle(\.kts)?|[^/]+\.csproj|Directory\.Build\.props)$/i.test(nameOf(path));

const perLine = (text, product, pattern, range = rangeOf) => text.split('\n').flatMap((line, index) => {
	const written = /^\s*(#|\/\/|<!--)/.test(line) ? null : pattern.exec(line)?.[1];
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
	const lines = text.split('\n');
	const at = lines.findIndex((line) => line.includes('<artifactId>spring-boot-starter-parent</artifactId>'));
	const near = at < 0 ? -1 : lines.findIndex((line, i) => i > at - 3 && i < at + 4 && /<version>/.test(line));
	const range = near >= 0 && rangeOf((/<version>\s*([\d.]+?)(?:\.RELEASE)?\s*<\/version>/.exec(lines[near]) ?? [])[1] ?? '');
	return range ? [{ product: 'spring-boot', range, line: near + 1 }] : [];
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
	[/\.csproj$|(^|\/)Directory\.Build\.props$/i, (text) => perLine(text, 'dotnet', DOTNET, dotnetRange)]
];

/** The frameworks a manifest declares, each with the versions it allows and its line. */
export function frameworksIn(path, text) {
	const read = READERS.find(([name]) => name.test(path))?.[1];
	return read ? read(text).map((found) => ({ ...found, path })) : [];
}
