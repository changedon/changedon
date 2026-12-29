// Finds the CI machines, managed Kubernetes versions and cloud runtimes a repository names. Pure functions: no file, no network.
const LINE_MAX = 500;
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const COMMENT = /^\s*(#|\/\/|\*|\/\*)/;

const linesOf = (text) => text.split('\n').map((line) => (line.length > LINE_MAX || COMMENT.test(line) ? '' : line.replace(/\s#.*$/, '').trimEnd()));
const indentOf = (line) => line.length - line.trimStart().length;
const bare = (value) => value.trim().replace(/^(['"])(.*)\1$/, '$2');

/** The system behind a label of GitHub: ubuntu-22.04-arm and macos-15-xlarge stop with ubuntu-22.04 and macos-15. */
const systemOf = (label) => /^(ubuntu-\d\d\.\d\d|macos-\d\d|windows-20\d\d)(?:-(?:arm|intel|large|xlarge))?$/.exec(label)?.[1] ?? null;

/** The values of a YAML key at a line: its scalar, its inline list, or the block list below it. */
function valuesAt(lines, index) {
	const [, dash = '', written] = /^\s*(- +)?['"]?[\w-]+['"]?\s*:\s*(.*)$/.exec(lines[index]);
	const inline = /^\[(.*)\]$/.exec(written)?.[1];
	if (inline !== undefined) return inline.split(',').map((value) => ({ value: bare(value), line: index + 1 }));
	if (written) return [{ value: bare(written), line: index + 1 }];
	const indent = indentOf(lines[index]) + dash.length;
	const values = [];
	for (let i = index + 1; i < lines.length; i += 1) {
		if (!lines[i].trim()) continue;
		const item = /^\s*- +(.*)$/.exec(lines[i]);
		if (indentOf(lines[i]) < indent || (indentOf(lines[i]) === indent && !item)) break;
		if (item) values.push({ value: bare(item[1]), line: i + 1 });
	}
	return values;
}

/** Whether a line sits under the `exclude` of a matrix: a combination that never runs. */
function isExcluded(lines, index) {
	let indent = indentOf(lines[index]) + 1;
	for (let i = index; i >= 0 && indent > 0; i -= 1) {
		if (!lines[i].trim() || indentOf(lines[i]) >= indent) continue;
		if (/^\s*exclude\s*:/.test(lines[i])) return true;
		indent = indentOf(lines[i]) + (/^\s*- /.test(lines[i]) ? 1 : 0);
	}
	return false;
}

/** The machines a workflow asks for, in `runs-on` or in the matrix key it reads. A list that asks for a self-hosted machine names a label of its owner. */
function runnersIn(text) {
	const lines = linesOf(text);
	const keys = new Set([...text.matchAll(/runs-on\s*:\s*['"]?\$\{\{\s*matrix\.(?:[\w-]+\.)*([\w-]+)\s*\}\}/g)].map(([, key]) => key));
	return lines.flatMap((line, index) => {
		const key = /^\s*(?:- +)?['"]?([\w-]+)['"]?\s*:/.exec(line)?.[1];
		if (key !== 'runs-on' && !keys.has(key)) return [];
		const values = valuesAt(lines, index);
		if (values.some(({ value }) => value === 'self-hosted') || isExcluded(lines, index)) return [];
		return values.flatMap(({ value, line: at }) => (systemOf(value) ? [{ product: 'github-runners', cycle: systemOf(value), line: at }] : []));
	});
}

const RUNTIME = '["\']?([a-z]+\\d+)["\']?';
const CLUSTER = '"v?(1\\.\\d+)(?:\\.\\d+)?"';
/** What each Terraform block says, and how deep in the block: the arguments of the resource itself, or of its build_config. */
const BLOCKS = [
	[/^\s*resource\s+"aws_eks_cluster"/, 'amazon-eks', new RegExp(`^\\s*version\\s*=\\s*${CLUSTER}$`), 1],
	[/^\s*resource\s+"azurerm_kubernetes_cluster"/, 'azure-kubernetes-service', new RegExp(`^\\s*kubernetes_version\\s*=\\s*${CLUSTER}$`), 1],
	[/^\s*resource\s+"google_cloudfunctions2?_function"/, 'google-cloud-functions', new RegExp(`^\\s*runtime\\s*=\\s*${RUNTIME}$`), 2],
	[/^\s*resource\s+"google_app_engine_standard_app_version"/, 'google-app-engine', new RegExp(`^\\s*runtime\\s*=\\s*${RUNTIME}$`), 1],
	[/^\s*module\s+"/, 'amazon-eks', new RegExp(`^\\s*(?:cluster|kubernetes)_version\\s*=\\s*${CLUSTER}$`), 1, /^\s*source\s*=\s*"terraform-aws-modules\/eks\/aws"/]
];

/** The lines of the block opened at `from`, each with its depth. */
function blockAt(lines, from) {
	const own = [];
	let depth = 0;
	for (let at = from; at < lines.length && (at === from || depth > 0); at += 1) {
		own.push({ line: at + 1, text: lines[at], depth });
		const code = lines[at].replace(/"(?:\\.|[^"\\])*"/g, '');
		depth += code.split('{').length - code.split('}').length;
	}
	return own;
}

function terraformIn(text) {
	const lines = linesOf(text);
	return lines.flatMap((opening, from) => {
		const [, product, version, deepest, source] = BLOCKS.find(([pattern]) => pattern.test(opening)) ?? [];
		const own = product ? blockAt(lines, from) : [];
		if (source && !own.some((l) => l.depth === 1 && source.test(l.text))) return [];
		return own.flatMap(({ line, text: written, depth }) => {
			const cycle = depth >= 1 && depth <= deepest && version.exec(written)?.[1];
			return cycle ? [{ product, cycle, line }] : [];
		});
	});
}

const perLine = (text, product, pattern) => linesOf(text).flatMap((line, index) => {
	const cycle = pattern.exec(line)?.[1];
	return cycle ? [{ product, cycle: cycle.replace('_', '.'), line: index + 1 }] : [];
});

/** The version of an EKS cluster in the file of eksctl or in a CloudFormation template. */
function eksIn(text) {
	const lines = linesOf(text);
	const opening = /^apiVersion:\s*['"]?eksctl\.io\//m.test(text) ? /^metadata:/ : /^\s+Type:\s*['"]?AWS::EKS::Cluster['"]?$/;
	return lines.flatMap((line, index) => {
		if (!opening.test(line)) return [];
		const after = lines.slice(index + 1);
		const end = after.findIndex((l) => l.trim() && indentOf(l) < Math.max(indentOf(line), 1));
		return perLine((end < 0 ? after : after.slice(0, end)).join('\n'), 'amazon-eks', /^\s+[Vv]ersion:\s*['"]?(1\.\d+)['"]?$/).slice(0, 1).map((f) => ({ ...f, line: f.line + index + 1 }));
	});
}

/** `gcloud functions deploy` on one line, or on several joined by a backslash. */
function gcloudIn(text) {
	let open = false;
	return linesOf(text).flatMap((line, index) => {
		open ||= /\bgcloud\s+(?:(?:alpha|beta)\s+)?functions\s+deploy\b/.test(line);
		const cycle = open && /--runtime[= ]["']?([a-z]+\d+)\b/.exec(line)?.[1];
		open &&= line.endsWith('\\');
		return cycle ? [{ product: 'google-cloud-functions', cycle, line: index + 1 }] : [];
	});
}

const AZURE_LANGUAGES = { node: 'node', python: 'python', java: 'java', dotnet: 'dotnet', 'dotnet-isolated': 'dotnet', powershell: 'powershell', powershell_core: 'powershell' };
/** Where the version of a function app is written: its Terraform keys, the key of Bicep, and the pair a flexible plan writes on two lines. */
const TF_STACK = /^\s*(node|python|java|dotnet|powershell_core)_version\s*=\s*"[~v]?(\d+(?:\.\d+)?)"$/;
const BICEP_STACK = /^\s*linuxFxVersion\s*:\s*'(node|python|java|powershell|dotnet-isolated|dotnet)\|(\d+(?:\.\d+)?)'$/i;
const FLEX_NAME = /^\s*(?:runtime_name\s*=\s*|name\s*:\s*)["'](node|python|java|powershell|dotnet-isolated)["']$/;
const FLEX_VERSION = /^\s*(?:runtime_version\s*=\s*|version\s*:\s*)["'](\d+(?:\.\d+)?)["']$/;

/** The language version as Azure lists it: node22, python3.11, java8 for 1.8, dotnet10 for 10.0. */
function azureCycle(language, version) {
	const name = AZURE_LANGUAGES[language.toLowerCase()];
	if (name === 'python' || name === 'powershell') return version.includes('.') ? name + version : null;
	return name + version.replace(/^1\.(?=8$)/, '').split('.')[0];
}

function azureFound(language, version, line) {
	const cycle = azureCycle(language, version);
	return cycle ? [{ product: 'azure-functions', cycle, line }] : [];
}

/** The name and the version of a runtime, written on two lines next to each other, in either order. */
const pairIn = (own) => own.flatMap(({ text, line }, index) => {
	const version = FLEX_VERSION.exec(text)?.[1];
	const name = version && [own[index - 1], own[index + 1]].map((beside) => FLEX_NAME.exec(beside?.text ?? '')?.[1]).find(Boolean);
	return name ? azureFound(name, version, line) : [];
});

const stackIn = (own, pattern) => own.flatMap(({ text, line }) => {
	const [, language, version] = pattern.exec(text) ?? [];
	return language ? azureFound(language, version, line) : [];
});

/** The function apps of a Terraform or Bicep file; a web app writes the same keys and has other dates. */
function functionAppsIn(text) {
	const lines = linesOf(text);
	return lines.flatMap((opening, from) => {
		if (/^\s*resource\s+"azurerm_(?:linux|windows)_function_app(?:_slot)?"/.test(opening)) return stackIn(blockAt(lines, from), TF_STACK);
		if (/^\s*resource\s+"azurerm_function_app_flex_consumption"/.test(opening)) return pairIn(blockAt(lines, from));
		if (!/^\s*resource\s+\w+\s+'Microsoft\.Web\/sites(?:\/slots)?@/i.test(opening)) return [];
		const own = blockAt(lines, from);
		return own.some(({ text: t, depth }) => depth === 1 && /^\s*kind\s*:\s*'[^']*functionapp/i.test(t)) ? [...stackIn(own, BICEP_STACK), ...pairIn(own)] : [];
	});
}

/** `az functionapp create` on one line, or on several joined by a backslash or a backtick. */
function azIn(text) {
	const lines = linesOf(text);
	return lines.flatMap((opening, from) => {
		if (!/\baz\s+functionapp\s+create\b/.test(opening)) return [];
		const last = lines.slice(from).findIndex((line) => !/[\\`]$/.test(line));
		const command = lines.slice(from, last < 0 ? undefined : from + last + 1);
		const language = /--runtime[= ]["']?(node|python|java|powershell|dotnet-isolated)\b/.exec(command.join('\n'))?.[1];
		const at = command.findIndex((line) => /--runtime-version[= ]["']?\d/.test(line));
		return language && at >= 0 ? azureFound(language, /--runtime-version[= ]["']?(\d+(?:\.\d+)?)/.exec(command[at])[1], from + at + 1) : [];
	});
}

/** The runtime of an app.yaml; the flexible one has other runtimes, under the same key. */
const appEngineIn = (text) => (/^(?:env\s*:\s*['"]?flex|vm\s*:\s*true)/m.test(text) ? [] : perLine(text, 'google-app-engine', new RegExp(`^runtime\\s*:\\s*${RUNTIME}$`)));

const READERS = [
	[WORKFLOW, runnersIn],
	[/\.tf$/i, terraformIn],
	[/\.ya?ml$/i, eksIn],
	[/\.(ya?ml|sh|bash)$/i, gcloudIn],
	[/\.(tf|bicep)$/i, functionAppsIn],
	[/\.(ya?ml|sh|bash|ps1)$/i, azIn],
	[/(^|\/)action\.ya?ml$/, (text) => perLine(text, 'github-actions-node', /^\s+using\s*:\s*['"]?(node\d+)['"]?$/)],
	[/(^|\/)(app|app[-_.][\w-]+|[\w-]+\.app)\.ya?ml$/i, appEngineIn],
	[/(^|\/)firebase\.json$/, (text) => perLine(text, 'google-cloud-functions', /^\s*"runtime"\s*:\s*"([a-z]+\d+)"\s*,?$/)],
	[/\.(ts|js|mjs|py|java|kt|cs)$/i, (text) => perLine(text, 'amazon-eks', /\bKubernetesVersion\.V(1_\d+)\b/)]
];

/** The machines, clusters and runtimes a file names, each with its product, its version and its line. */
export const cloudsIn = (path, text) => READERS.filter(([name]) => name.test(path)).flatMap(([, read]) => read(text)).map((found) => ({ ...found, path }));
