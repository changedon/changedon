// Finds, in the text of a file, the AI models it calls and the runtimes it declares. Pure functions: no file, no network.
// A reference that may mean something else is returned in "aside" with its reason, never as a finding.
import { apisIn } from './apis.mjs';
import { constantRows, tableRows } from './catalogues.mjs';
import { cloudsIn } from './clouds.mjs';
import { entriesOf } from './entries.mjs';
import { isManifest } from './frameworks.mjs';

const NOT_READ = /(^|\/)([^/]*[-_]tests?|tests?|__tests__|specs?|e2e|[^/]*[-_]e2e|([^/]*[-_])?fixtures?|testdata|test[-_]?utils?|testing|[^/]*test[-_]support|_data|__mocks__|mocks?|__data__|ISSUE_TEMPLATE|\.agents|\.claude|\.cursor|cassettes|snapshots?|__snapshots__|docs?|node_modules|vendor|third_party|dist|changelogs?|release[-_]?notes?|migrations|results?|[^/]*[-_]results|recorded[^/]*|outputs?|seeds?|seed(er|ers|ing)|samples?|examples?|cookbooks?|tutorials?|marketplaces|evals|traces?|[^/]*[-_]traces?)\/|(^|\/)((tests?|e2e|smoke)[-_][^/]*|conftest\.py|tests?\.[^/]+|testing\.[^/]+|[^/]*mock[^/]*|examples\.[^/]+|[^/]*test[-_]?(utils?|helpers?|data|kit)\.[^/]+|[^/]*(\.|_|-)(test|tests|vitest|spec|e2e|smoke|stories|browser|generated|examples)\.[^/]+|[^/]*\.(client|server|unit|integration)tests?\.[^/]+|[^/]*\.min\.js|[^/]*(results?|outputs?|fixtures?)\.jsonl?|[^/]*(tiktoken|tokeni[sz]er)[^/]*|[^/]*lock(file)?\.(json|yaml|yml|toml)|[^/]*\.lock)$/i;
/** Programs and data named as invented, recorded or made to check, and data of prices, outside the folders above. */
const INVENTED = /(^|\/)[^/]*sample[-_]?apps?\/|(^|\/)scripts\/([^/]+\/)*(verify|repro|replay)[-_][^/]*$|(^|[/_-])pric(es|ing)\.(json|ya?ml)$|(^|\/)[^/]*reports?[-_]artifacts\/|\.test-d\.[cm]?tsx?$|((^|[/_-])example|(^|[/._-])(fake|dummy)([-_]\w*|(data|clients?|api|server|responses?|store|db|models?|llm|chat|providers?|services?)\w*)?)\.([cm]?[jt]sx?|py|go|rb|java|cs|php|rs|json)$/i;
const TEST_CLASSES = /(^|\/)[^/]*Tests?(\.[^/]+)?\/|[^/]*Tests?\.(cs|java|kt|scala|php|swift)$/;
const CODE = /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx|vue|svelte|astro|py|go|rb|java|kt|cs|rs|php|swift|scala|ex|exs|dart|json|ya?ml|toml|ini|cfg|conf|properties|tf|tfvars|bicep|sh|bash|ps1)$/i;
const ENV = /(^|\/)\.env(\.[^/]+)?$|\.env$/i;
const DOCKERFILE = /(^|\/)(Dockerfile|Containerfile)(\.[^/]+)?$|\.dockerfile$/i;
const PLAIN_VALUES = /\.(ya?ml|toml|ini|cfg|conf|properties|sh|bash)$/i;
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$|(^|\/)action\.ya?ml$/;

/** Tells whether a path is read: tests, documentation, vendored and lock files, recorded results, migrations and token counters are not. */
export const isRead = (path) => !NOT_READ.test(path) && !(INVENTED.test(path) && !WORKFLOW.test(path)) && !TEST_CLASSES.test(path) && (CODE.test(path) || ENV.test(path) || DOCKERFILE.test(path) || isManifest(path) || /(^|\/)\.(nvmrc|node-version|python-version)$/.test(path));

const OWN_PREFIX = { 'gemini-api': /^(gemini\/|google_genai:|google\/|models\/)$/, openai: /^(openai[/:])$/, claude: /^(anthropic[/:])$/, 'google-cloud': /^(vertex_ai\/|google_vertexai:|google-vertex[/:]|publishers\/google\/models\/|.*\/publishers\/google\/models\/)$/ };
const OTHER_HOST = /azure|openrouter|bedrock|github[-_ ]?models|models\.inference\.ai|ai[-_]gateway|portkey|[-_]compatible|localai|lemonade|aihubmix|aimlapi|requesty|cometapi|therouter|copilot|zenmux|opencode[-_ ]?zen|302\.?ai|new-?api|gateway\.|dashscope|aliyuncs/i;
/** An address to send the calls to that is neither OpenAI's nor Anthropic's. */
const OTHER_ADDRESS = /(?:api_?(?:base|url|host)|base_?(?:url|uri|path)|endpoint)\w*['"]?\s*(?::\s*\w+\s*)?[:=(]\s*['"`]https?:\/\/(?![\w.-]*(?:openai\.com|anthropic\.com|claude\.com|localhost|127\.0\.0\.1))/i;
const ON_VERTEX = /vertex|aiplatform\.googleapis\.com|publishers\/google\/models/i;
/** An option that turns Vertex off names the other platform. */
const VERTEX_OFF = /(use_?)?vertex_?ai(_?enabled)?['"]?\s*[:=]\s*['"]?(false|0)\b/gi;
const ON_GEMINI_API = /generativelanguage|google[-_ ]?ai[-_ ]?studio|aistudio\.google|ai\.google\.dev|provider\w*['"]?\s*[:=]\s*['"](google|gemini)['"]|GEMINI_API_KEY|GOOGLE_API_KEY|google\.generativeai|@google\/generative-ai|ChatGoogleGenerativeAI|createGoogleGenerativeAI|@ai-sdk\/google['"]/;
const NAMES_ONLY = /(==|!=|=~|\bcase|\bin|\bnot|\bis)\s*$|(\b|_)(includes|startswith|endswith|contains|has|indexOf|match|equals|encoding_for_model|encodingForModel|encoding_for|get_encoding|replace|get)\s*\(\s*$/i;
/** A question about a model, not a call to it: what it costs, how much it holds, what it supports. */
const ASKED_ABOUT = /^(cost|completion_?cost|estimat|count|get|resolve|calc|comput|look_?up|max|num|supports).*(cost|pric(e|ing)|tokens?|ttl|context_?(window|limit|length|size))$|^cost_per_\w+$|^supports_?\w*$/i;
const MADE_WITH = /(creat|generat|writt|author|made|assist)\w*[-_ ]?(by|tool|with)['"]?\s*[:=]\s*$/i;
const LISTING_KEY = /(^|[{,\s])['"]?(id|name|value|label|title|slug|key|alias|display_?name|description|example|examples|placeholder|generation|family)['"]?\s*[:=]\s*$/i;
const IN_A_TEXT = /\b(e\.g\.|i\.e\.|such as|for example|like)[,:]?\s*$/i;
const SAID_OLD = /deprecated|retired|obsolete/i;
const MODEL_WORD = /model/i;
const CALL_WORD = /model|llm|engine|chat|claude|openai|gpt|whisper|tts|speech|voice|image|embed|transcri|complet|generat|judge/i;
const TOKEN_COUNT = /tiktoken|token_?counter|(count|len|num|estimate)\w*tokens?|tokens?_?(size|count|len)|token_?model|tokenizer/i;
const RECORD = /(metadata|log(ger|ging)?|tracking|analytics|posthog\w*)\W*[=:(]?\s*[[{(]+\s*$/i;
const SAMPLE = /(samples?(_?data)?|examples?|fixtures?|mocks?|dry_?run\w*|previews?|placeholders?|demo_?data)\W*[=:(]?\s*[[{(]+\s*$/i;
/** A list or a tuple named after several models: a menu, whatever builds each of its entries. */
const MENU = /models\w*['"]?\s*(?::[^=]*)?[=:]\s*[[(]\s*$/i;
const TRACE = /\bspan\b|span_?name|set_?attributes?\(|instrumentation_params/i;
const EXAMPLES = /examples?['"]?\s*[:=(]/i;
const PREFIX_TEST = /\w*(prefix|suffix|matches|contains|includes|(starts|ends)_?with|equals\w*|compare\w*|strcmp|in_array)\s*\([^()]*$/i;
const ATTRIBUTE_KEY = /['"][\w-]+(\.[\w-]+)+['"]\s*:\s*$/;
const ANSWER_KEY = /(^|[{,\s])['"]?(usage|choices|finish_reason|tokens|(total|input|output|prompt|completion)_tokens)['"]?\s*:/;
const EXCHANGE_KEY = /"(usage|choices|finish_?reason|(?!max_?)\w*(input|output|prompt|completion|total)_?tokens|\w*(trace|span|observation)_?id)"\s*:|"role"\s*:\s*"(user|assistant)"/i;
/** The name of a model, whether it has an end date or not. */
const MODEL_NAME = /^(?=.*\d)(chatgpt|gpt|o\d|claude|gemini|gemma|text-embedding|dall-e|whisper|tts|llama|mistral|mixtral|deepseek|qwen|grok)[\w.:-]*$/i;
const CONSTANTS_FROM = 3;
const CATALOGUE_FROM = 9;
const CATALOGUE_IN_CODE_FROM = 6;
const LISTED_FROM = 5;

const isComment = (before) => /^\s*(\/\/|#|\*|\/\*|--|<!--|;)/.test(before) || /(^|[^:])\/\/|\s#\s/.test(before);

/** The innermost bracket still open: "[", "{", "(" for a call and "tuple" for a group of values. */
function openBracket(before) {
	const open = [];
	for (const [index, c] of [...before].entries()) {
		if (c === '(') open.push(/[\w\])]$/.test(before.slice(0, index)) ? '(' : 'tuple');
		else if ('[{'.includes(c)) open.push(c);
		else if (')]}'.includes(c)) open.pop();
	}
	return open.at(-1) ?? '';
}

/** Whether a value stands among others in a list, a tuple or a set. */
function amongOthers(before, after) {
	const bracket = openBracket(before);
	if (bracket === '[') return /[[,]\s*$/.test(before);
	return ['{', 'tuple'].includes(bracket) && /[({,]\s*$/.test(before) && /^\s*[,})]/.test(after) && (/,\s*$/.test(before) || /^\s*,/.test(after));
}

/** Why a known identifier at this place of a line is not a call, or null when it is the value the code uses. */
function listedOnly(before, after) {
	if (/\btest_/i.test(before)) return 'the model of a test';
	if (IN_A_TEXT.test(before)) return 'an example in a text';
	if (ATTRIBUTE_KEY.test(before)) return 'an attribute of a trace, not a call';
	if (/deployment/i.test(before)) return 'the name of a deployment, not of a model';
	if (SAID_OLD.test(before)) return 'already marked as retired in the code';
	if (/\b(assert|expect)\w*!?\s*[.(]|^\s*assert\b/.test(before)) return 'checked by a test';
	if (MADE_WITH.test(before)) return 'named, not called';
	if (NAMES_ONLY.test(before) || PREFIX_TEST.test(before)) return 'named, not called';
	if (/^\s*(==|!=|(not\s+)?in\b)/.test(after)) return 'named, not called';
	if (/[^|]\|\s*$/.test(before) || /^\s*\|\s*['"]/.test(after)) return 'part of a type';
	if (/^\s*:/.test(after) && !/\?\s*$/.test(before)) return 'key of a table';
	if (/['"][\w./-]*\d[\w./-]*['"]\s*:\s*$/.test(before)) return 'named, not called';
	if (LISTING_KEY.test(before)) return 'entry of a list of models';
	if (amongOthers(before, after)) return 'entry of a list of models';
	if (/^\s*(['"`][^'"`]*['"`]\s*,\s*)*$/.test(before)) return 'entry of a list of models';
	return null;
}

const SHELL_DEFAULT = /\$\{\w+: $/;

/** Whether a quote at this place of a line opens inside another text. */
function insideText(line, index) {
	let open = null;
	for (let i = 0; i < index; i += 1) {
		if (line[i] === '\\') i += 1;
		else if (open) open = line[i] === open ? null : open;
		else if ('"\'`'.includes(line[i])) open = line[i];
	}
	return open !== null;
}

/** The identifier as a whole value: quoted, or the bare value of a configuration file. */
function valueAt(line, start, end, plain) {
	const quote = line[start - 1];
	if (['"', "'", '`'].includes(quote) && insideText(line, start - 1)) return null;
	if (['"', "'", '`'].includes(quote) && line[end] === quote) return { before: line.slice(0, start - 1), after: line.slice(end + 1) };
	const before = line.slice(0, start);
	const after = line.slice(end);
	if (!plain) return null;
	if (SHELL_DEFAULT.test(before) && after.startsWith('}')) return { before, after: '' };
	return /([:=]\s*|^\s*-\s+)$/.test(before) && /^\s*(#.*)?$/.test(after) ? { before, after: '' } : null;
}

const USED_AFTER = /([=:(,?]|\|\||&&|=>|\breturn|\belse|\bor|\bdefault|^\s*-)\s*$/;

/** The platforms of Google a text names: its Gemini API, Google Cloud, or both. */
function googleIn(text) {
	const read = text.replace(VERTEX_OFF, 'google-ai-studio');
	return { api: ON_GEMINI_API.test(read), cloud: ON_VERTEX.test(read) };
}

const NEGATED = /\bnot\b|!|\bunless\b/;
/** Vertex is called here: a name that only holds the word, a parameter or a condition, does not tell. */
const CALLS_VERTEX = /vertex_?ai\w*['"]?\s*[:=]\s*['"]?true\b|\b(create|chat|new\s+)?vertex(ai)?\w*\(|provider\w*['"]?\s*[:=]\s*['"][\w-]*vertex|['"][\w.-]+[:/]vertex[\w-]*['"]\s*:|aiplatform\.googleapis\.com|publishers\/google\/models/i;

/** The platforms of Google a model is called on. When the file names both, only the entry of the model and the lines that open a block around it tell. */
function googleFor(lines, index, entry, inFile) {
	if (!inFile.api || !inFile.cloud) return inFile;
	for (const around of [lines[index], entry, ...blocksAround(lines, index).filter((line) => !isComment(line))]) {
		const near = { api: googleIn(around).api, cloud: CALLS_VERTEX.test(around) && !/^\s*(async\s+)?(def|func|function|fn)\b/.test(around) };
		if (near.api || near.cloud) return NEGATED.test(around) ? inFile : near;
	}
	return inFile;
}

function hostOf(prefix, model, text, near) {
	if (prefix && !OWN_PREFIX[model.host].test(prefix)) return 'called through another platform, whose dates differ';
	if (['openai', 'claude'].includes(model.host)) return !prefix.endsWith(':') && (OTHER_HOST.test(text) || OTHER_ADDRESS.test(text)) ? 'the file also names another platform, whose dates differ' : null;
	if (prefix) return null;
	const { api, cloud } = near();
	if (model.host === 'gemini-api') return api && !cloud ? null : 'the file does not say it calls the Gemini API';
	return cloud && !api ? null : 'the date holds for Google Cloud, not for the Gemini API';
}

function modelAt(token, models) {
	for (let from = 0; from < token.length; from += 1) {
		if (from && !'/:.'.includes(token[from - 1])) continue;
		const model = models.get(token.slice(from));
		if (model) return { model, prefix: token.slice(0, from) };
	}
	return null;
}

function readLine(written, plain, models, text, near) {
	const line = written.replaceAll(':-', ': ');
	const found = [];
	for (const match of line.matchAll(/[A-Za-z0-9][\w@./:-]*/g)) {
		const known = modelAt(match[0], models);
		const place = known && valueAt(line, match.index, match.index + match[0].length, plain);
		if (!place || isComment(place.before)) continue;
		const { model, prefix } = known;
		const id = match[0].slice(prefix.length);
		if (!/[-.@]/.test(id) && !MODEL_WORD.test(place.before)) continue;
		const unsaid = !plain && !CALL_WORD.test(place.before) ? 'the line does not say it is a model called' : null;
		const reason = listedOnly(place.before, place.after) ?? hostOf(prefix, model, text, () => near(match.index)) ?? unsaid;
		if (!reason && !USED_AFTER.test(place.before)) continue;
		found.push({ id, element: model, reason, column: match.index });
	}
	return found;
}

/** The lines of a Python file, emptied inside triple quotes: they hold examples and prompts, not calls. */
function withoutDocstrings(text) {
	let open = null;
	return text.split('\n').map((line) => {
		const inside = open;
		for (const [mark] of line.matchAll(/"""|'''/g)) {
			if (!open) open = mark;
			else if (open === mark) open = null;
		}
		return inside ? '' : line;
	});
}

/** The lines of a JavaScript file, emptied inside a template that spans several lines: they hold texts and prompts, not calls. */
function withoutTemplates(text) {
	let open = false;
	return text.split('\n').map((line) => {
		const inside = open;
		const marks = isComment(line) ? 0 : line.replace(/\\./g, '').split('`').length - 1;
		if (marks % 2) open = !open;
		return inside ? '' : line;
	});
}

const C_LIKE = /\.([cm]?[jt]s|[jt]sx|vue|svelte|astro|go|java|kt|cs|rs|php|swift|scala|dart)$/;

/** The lines emptied inside a comment that spans several of them; one that never closes is no comment. */
function withoutBlockComments(lines) {
	const read = [...lines];
	for (let from = 0; from < read.length; from += 1) {
		const at = read[from].lastIndexOf('/*');
		if (at < 0 || read[from].includes('*/', at + 2) || !/(^|[\s;,(){}])$/.test(read[from].slice(0, at)) || isComment(read[from].slice(0, at)) || insideText(read[from], at)) continue;
		const to = read.findIndex((line, index) => index > from && line.includes('*/'));
		if (to < 0) return read;
		read[from] = read[from].slice(0, at);
		read.fill('', from + 1, to);
		read[to] = read[to].slice(read[to].indexOf('*/') + 2);
	}
	return read;
}

/** The lines of a Rust file, emptied from its test module on. */
function withoutRustTests(text) {
	const lines = text.split('\n');
	const from = lines.findIndex((line) => /^\s*#\[cfg\((all\()?test\b/.test(line));
	return from < 0 ? lines : lines.map((line, index) => (index < from ? line : ''));
}

function codeLines(path, text) {
	if (/\.rs$/.test(path)) return withoutRustTests(text);
	if (/\.py$/.test(path)) return withoutDocstrings(text);
	return /\.([cm]?[jt]s|[jt]sx|vue|svelte|astro)$/.test(path) ? withoutTemplates(text) : text.split('\n');
}

const linesOf = (path, text) => (C_LIKE.test(path) ? withoutBlockComments(codeLines(path, text)) : codeLines(path, text));

/** Whether a source file gives many values to the same key of a model: it describes a choice of models. */
function listsModels(lines) {
	const values = new Map();
	for (const line of lines) {
		for (const [, key, value] of line.matchAll(/(?:^|[{,\s])['"]?(\w*(?:model|id|name)\w*)['"]?\s*:\s*['"]([\w@./:-]*\d[\w@./:-]*)['"]/gi)) {
			values.set(key, (values.get(key) ?? new Set()).add(value));
		}
	}
	return [...values.values()].some((found) => found.size >= LISTED_FROM);
}

const indentOf = (line) => line.length - line.trimStart().length;

/** The lines that open the blocks around a line, the closest first. */
function blocksAround(lines, index) {
	const openings = [];
	let indent = indentOf(lines[index]);
	for (let i = index - 1; i >= 0 && indent > 0; i -= 1) {
		const line = lines[i];
		if (!line.trim() || line.trim() === '{' || indentOf(line) >= indent) continue;
		openings.push(line);
		indent = indentOf(line);
	}
	return openings;
}

const isUnder = (path, folders) => path.split('/').some((_, depth, parts) => folders.has(parts.slice(0, depth + 1).join('/')));

/** The dated models a file calls. `models` maps an identifier to its dated element, `catalogues` comes from cataloguesIn (catalogues.mjs). */
export function modelsIn(path, text, models, catalogues = new Set()) {
	const plain = PLAIN_VALUES.test(path) || ENV.test(path) || DOCKERFILE.test(path);
	const lines = linesOf(path, text);
	const countsTokens = (index) => TOKEN_COUNT.test(lines.slice(Math.max(0, index - 5), index + 1).join('\n'));
	const exemplifies = (index) => EXAMPLES.test(lines.slice(Math.max(0, index - 3), index + 1).join('\n'));
	const inside = (index, pattern) => blocksAround(lines, index).some((opening) => pattern.test(opening));
	const recorded = (index) => inside(index, RECORD);
	const sampled = (index) => inside(index, SAMPLE);
	const offered = (index) => inside(index, MENU);
	const enumerated = (index) => inside(index, /\benum\b/i) || /^\s*case\s+\w+\s*=/.test(lines[index]);
	const traced = (index) => recorded(index) || TRACE.test(lines.slice(Math.max(0, index - 3), index + 1).join('\n'));
	const answers = (index) => lines.slice(Math.max(0, index - 3), index + 4).some((line) => ANSWER_KEY.test(line));
	const once = (make) => {
		let made;
		return () => (made ??= make());
	};
	const entries = once(() => entriesOf(path, lines));
	const google = once(() => googleIn(text));
	const isModel = (name) => models.has(name) || MODEL_NAME.test(name);
	const rows = once(() => new Set([...tableRows(lines, isModel), ...(plain ? [] : constantRows(lines, isModel))]));
	const listed = (index, column) => rows().has(index) || entries().isDescribed(index, column);
	const asked = (index, column) => ASKED_ABOUT.test(entries().calleeAt(index, column));
	const reasons = [[countsTokens, 'used to count tokens'], [answers, 'part of an answer, not of a call'], [exemplifies, 'an example in a text'], [traced, 'an attribute of a trace, not a call'], [enumerated, 'entry of a list of models'], [offered, 'entry of a list of models'], [sampled, 'an example in a text']];
	const whyNot = (index) => reasons.find(([holds]) => holds(index))?.[1] ?? null;
	const all = lines.flatMap((line, index) => {
		if (line.length > 2000) return [];
		return readLine(line, plain, models, text, (column) => googleFor(lines, index, entries().textAt(index, column), google())).map(({ column, ...f }) => ({ ...f, path, line: index + 1, reason: f.reason ?? (listed(index, column) ? 'entry of a list of models' : asked(index, column) ? 'named, not called' : whyNot(index)) }));
	});
	const idAt = new Map(all.map((f) => [f.line, f.id]));
	const isRow = (from) => Array.from({ length: CONSTANTS_FROM }, (_, i) => from + i).every((line) => idAt.has(line));
	const isDeclared = (line) => /=\s*['"`][^'"`]+['"`]\s*;?\s*$/.test(lines[line - 1]) && Array.from({ length: CONSTANTS_FROM }, (_, i) => line - i).some(isRow);
	const isJson = /\.json$/.test(path);
	const settings = plain || isJson;
	const catalogue = new Set(all.map((f) => f.id)).size >= (settings ? CATALOGUE_FROM : CATALOGUE_IN_CODE_FROM) || (!settings && listsModels(lines));
	const whole = isUnder(path, catalogues) ? 'the file is a catalogue of models' : isJson && EXCHANGE_KEY.test(text) ? 'the file records exchanges with a model' : catalogue ? 'the file is a catalogue of models' : null;
	const judged = all.map((f) => ({ ...f, reason: f.reason ?? (!plain && isDeclared(f.line) ? 'entry of a list of models' : whole) }));
	return { used: judged.filter((f) => !f.reason), aside: judged.filter((f) => f.reason) };
}

const IMAGES = { node: 'nodejs', python: 'python', golang: 'go', ruby: 'ruby', 'dotnet/aspnet': 'dotnet', 'dotnet/runtime': 'dotnet', 'dotnet/sdk': 'dotnet' };
const MAJOR_ONLY = new Set(['nodejs']);

/** The release cycle of a version: 20.11.1 is 20 for Node.js, 3.9.7 is 3.9 for Python; null when the version is not written. */
export function cycleOf(product, version) {
	const [, major, minor] = /^v?(\d+)(?:\.(\d+))?(?:\.(?:\d+|x|\*))*$/.exec(String(version).trim().replace(/\.[x*]$/, '')) ?? [];
	if (!major) return null;
	if (MAJOR_ONLY.has(product)) return major;
	if (product === 'dotnet') return Number(major) >= 5 ? major : minor && `${major}.${minor}`;
	return minor === undefined ? null : `${major}.${minor}`;
}

/** The only major a Node.js range allows; null for an open range or several majors. */
export function onlyMajor(range) {
	const text = String(range).trim();
	const bounded = /^>=\s*(\d+)[\d.]*\s+<\s*(\d+)(\.0)*(-0)?$/.exec(text);
	if (bounded) return Number(bounded[2]) === Number(bounded[1]) + 1 ? bounded[1] : null;
	return /^[v^~=]?\s*(\d+)(\.(\d+|x|\*))*$/.exec(text)?.[1] ?? null;
}

const runtime = (product, version, line) => {
	const cycle = version && cycleOf(product, version);
	return cycle ? [{ product, cycle, line }] : [];
};

const eachLine = (text, read) => text.split('\n').flatMap((line, index) => read(line, index + 1));

function engines(text) {
	let range;
	try {
		range = JSON.parse(text).engines?.node;
	} catch {
		return [];
	}
	if (typeof range !== 'string') return [];
	const lines = text.split('\n');
	const from = lines.findIndex((l) => /"engines"\s*:/.test(l));
	const at = lines.findIndex((l, i) => i >= from && /"node"\s*:/.test(l));
	return runtime('nodejs', onlyMajor(range), at + 1);
}

const setupVersions = (text) => eachLine(text, (line, n) => {
	const [, name, version] = /^\s*(?:-\s+)?(node|python)-version\s*:\s*['"]?(\d[\w.*]*)['"]?\s*(?:#.*)?$/.exec(line) ?? [];
	return name ? runtime(name === 'node' ? 'nodejs' : 'python', version, n) : [];
});

const baseImages = (text) => eachLine(text, (line, n) => {
	const [, image, tag] = /^\s*FROM\s+(?:--platform=\S+\s+)?([\w./-]+):v?(\d[\w.]*)(?:-[\w.-]+)?(?:@\S+)?(?:\s|$)/i.exec(line) ?? [];
	const product = image && IMAGES[image.replace(/^(docker\.io\/)?(library\/)?|^public\.ecr\.aws\/docker\/library\/|^mcr\.microsoft\.com\//, '')];
	return product ? runtime(product, tag, n) : [];
});

const LAMBDA_FILE = /\.(ya?ml|json|tf|ts|js|mjs|py|toml)$/i;
const lambdaRuntimes = (text) => eachLine(text, (line, n) => {
	if (/^\s*(#|\/\/|\*)/.test(line) || !/runtime/i.test(line) || blocksAround(text.split('\n'), n - 1).some((opening) => SAMPLE.test(opening))) return [];
	const [, written] = /\bruntime['"]?\s*[:=]\s*['"]?((?:(?:nodejs|python|ruby|java|dotnet|dotnetcore|go)\d|provided)[\w.]*)['"]?\s*,?\s*(?:[#}].*)?$/i.exec(line) ?? [];
	const [, name, version] = /\bRuntime\.(NODEJS|PYTHON|RUBY)_(\d+(?:_(?:\d+|X))?)\b/.exec(line) ?? [];
	const cycle = written ?? (name && `${name}${version.replace('_', '.')}`.toLowerCase());
	return cycle ? [{ product: 'aws-lambda', cycle, line: n }] : [];
});

/** The runtimes a file declares, each with its product and release cycle. */
export function runtimesIn(path, text) {
	const name = path.split('/').at(-1);
	const clouds = cloudsIn(path, text);
	const elsewhere = new Set(clouds.map((f) => f.line));
	const found = [];
	if (name === 'package.json') found.push(...engines(text));
	if (name === '.nvmrc' || name === '.node-version') found.push(...runtime('nodejs', text.trim().split('\n')[0], 1));
	if (name === '.python-version') found.push(...runtime('python', text.trim().split('\n')[0], 1));
	if (WORKFLOW.test(path)) found.push(...setupVersions(text));
	if (DOCKERFILE.test(path)) found.push(...baseImages(text));
	if (LAMBDA_FILE.test(path)) found.push(...lambdaRuntimes(text).filter((f) => !elsewhere.has(f.line)));
	return [...found.map((f) => ({ ...f, path })), ...clouds, ...apisIn(path, text)];
}
