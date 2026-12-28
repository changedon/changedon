// Finds the systems and databases a repository runs from official container images. Pure functions: no file, no network.
import { prefixRange } from './versions.mjs';

const SYSTEMS = { alpine: 'alpine-linux', debian: 'debian', ubuntu: 'ubuntu' };
const DATABASES = { postgres: 'postgresql', mysql: 'mysql', mariadb: 'mariadb', redis: 'redis', mongo: 'mongodb', 'postgis/postgis': 'postgresql', 'pgvector/pgvector': 'postgresql' };
const CODENAMES = {
	debian: { stretch: '9', buster: '10', bullseye: '11', bookworm: '12', trixie: '13' },
	ubuntu: { bionic: '18.04', focal: '20.04', jammy: '22.04', noble: '24.04', resolute: '26.04' }
};
const REGISTRY = /^(public\.ecr\.aws\/docker\/library\/|mirror\.gcr\.io\/(library\/)?|(docker\.io\/)?(library\/)?)/;
const LINE_MAX = 500;
const DOCKERFILE = /(^|\/)(Dockerfile|Containerfile)(\.[^/]+)?$|\.dockerfile$/i;
const YAML = /\.ya?ml$/i;

/** The system named by the end of a tag: 3.11-slim-bullseye is Debian 11, 20-alpine3.18 is Alpine 3.18. */
function systemOf(tag) {
	const alpine = /(?:^|-)alpine(\d+\.\d+)(?:-|$)/.exec(tag)?.[1];
	if (alpine) return [{ product: 'alpine-linux', range: prefixRange(alpine) }];
	for (const [product, names] of Object.entries(CODENAMES)) {
		const name = tag.split('-').find((part) => Object.hasOwn(names, part));
		if (name) return [{ product, range: prefixRange(names[name]) }];
	}
	return [];
}

/** The systems and databases of one image reference, such as postgres:13-alpine3.18. */
export function productsOf(reference) {
	const [, image, tag] = /^([\w./-]+):([\w.-]+)(?:@sha256:\w+)?$/.exec(reference) ?? [];
	if (!image) return [];
	const name = image.replace(REGISTRY, '');
	if (!SYSTEMS[name] && !DATABASES[name] && name.includes('/')) return [];
	const version = /^(?:pg)?v?(\d+(?:\.\d+)*)(?=-|$)/.exec(tag)?.[1];
	const own = SYSTEMS[name] ?? DATABASES[name];
	return [...(own && version ? [{ product: own, range: prefixRange(version) }] : []), ...systemOf(tag)];
}

const FROM = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/i;
const IMAGE = /^\s*(?:-\s+)?image\s*:\s*['"]?([^\s'"#]+)['"]?\s*(?:#.*)?$/;

/** The systems and databases a Dockerfile, a compose file, a workflow or a manifest runs, with their line. */
export function imagesIn(path, text) {
	const pattern = DOCKERFILE.test(path) ? FROM : YAML.test(path) ? IMAGE : null;
	if (!pattern) return [];
	return text.split('\n').flatMap((line, index) => productsOf((line.length <= LINE_MAX && pattern.exec(line)?.[1]) || '').map((found) => ({ ...found, path, line: index + 1 })));
}
