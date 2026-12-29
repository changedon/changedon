// Where the name of an AI model stands: a table, a catalogue in many files, and the platform of Google it is called on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cataloguesIn } from '../client/src/check/catalogues.mjs';
import { isRead, modelsIn } from '../client/src/check/references.mjs';

const OPENAI = { host: 'openai', name: 'x', date: '2027-01-14' };
const MODELS = new Map([['gpt-4o', OPENAI], ['gpt-4.1', OPENAI], ['o3', OPENAI], ['gemini-2.5-flash', { host: 'google-cloud', name: 'g', date: '2026-10-20' }]]);
const used = (path, text, catalogues) => modelsIn(path, text, MODELS, catalogues).used.map((f) => `${f.id}:${f.line}`);

test('a table whose rows call the same constructor lists models', () => {
	const row = (name) => `    ModelCapability("${name}", window=128_000),\n`;
	assert.deepEqual(used('caps.py', `ALL = build(\n${row('gpt-5.5')}    # older ones\n\n${row('gpt-4o')}${row('gpt-4.1')})\n`), []);
	assert.deepEqual(used('Sizes.java', ['o3', 'gpt-4o', 'gpt-5.5'].map((n) => `    new ModelSize("${n}", 1),\n`).join('')), []);
});

test('constants that only name several models list them; one alone, or one named after its use, is a call', () => {
	assert.deepEqual(used('speech.go', 'const (\n\tModelGPT4o SpeechModel = "gpt-4o"\n\tModelTTS1  SpeechModel = "tts-1"\n)\n'), []);
	assert.deepEqual(used('a.ts', "export const GPT_4O = 'gpt-4o';\nrun();\nexport const GPT_4_1 = 'gpt-4.1';\n"), []);
	assert.deepEqual(used('Names.java', 'static final String GPT_4O = "gpt-4o";\nrun();\nstatic final String GPT_4_1 = "gpt-4.1";\n'), []);
	assert.deepEqual(used('a.ts', "const GPT_4O = 'gpt-4o';\nconst API_V1 = 'v1';\n"), ['gpt-4o:1']);
	assert.deepEqual(used('a.ts', "const GPT_4O_MODEL = 'gpt-4o';\n"), ['gpt-4o:1']);
	assert.deepEqual(used('a.py', 'CHAT_MODEL = "gpt-4o"\nJUDGE_MODEL = "gpt-4.1"\n'), ['gpt-4o:1', 'gpt-4.1:2']);
});

test('calls that follow one another are no table', () => {
	const three = (...rows) => rows.map((row) => `${row}\n`).join('');
	assert.deepEqual(used('a.py', three('p.add_argument("--input", required=True)', 'p.add_argument("--model", default="gpt-4o")', 'p.add_argument("--temp", default=0.2)')), ['gpt-4o:2']);
	assert.deepEqual(used('a.go', three('w.WriteField("a", "b")', 'w.WriteField("model", "gpt-4o")', 'w.WriteField("c", "d")')), ['gpt-4o:2']);
	assert.deepEqual(used('a.py', three('    Agent("planner", model="gpt-4o"),', '    Agent("writer", model="gpt-4o"),', '    Agent("judge", model="gpt-4o"),')), ['gpt-4o:1', 'gpt-4o:2', 'gpt-4o:3']);
	assert.deepEqual(used('a.py', three('    ask_llm("gpt-4o", q),', '    ask_llm("gpt-4.1", q),', '    ask_llm("gpt-5.5", q),')), ['gpt-4o:1', 'gpt-4.1:2']);
	assert.deepEqual(used('a.py', three('    ChatModel("gpt-4o"),', '    ChatModel("gpt-4.1"),')), ['gpt-4o:1', 'gpt-4.1:2']);
});

test('an entry that gives the price or the sizes of a model describes it', () => {
	assert.deepEqual(used('a.ts', 'const DATA = { cost: [{ model: "gpt-4o", usd: 12.4 }] };\n'), []);
	assert.deepEqual(used('a.ts', 'const e = {\n  model: "gpt-4o",\n  pricing: [\n    { input: 1 },\n  ],\n};\n'), []);
	assert.deepEqual(used('a.ts', 'const e = {\n  model: "gpt-4o", // the big one\n  supportsVision: true,\n};\n'), []);
	assert.deepEqual(used('a.py', 'x = ModelInfo(model="gpt-4o", input_cost=2.5)\n'), []);
	assert.deepEqual(used('a.json', '{\n  "model": "gpt-4o",\n  "input_cost_per_token": 1\n}\n'), []);
	assert.deepEqual(used('a.yaml', '- model: gpt-4o\n  pricing:\n    input: 1\n'), []);
});

test('the options of a call, its texts, its schema and the settings around it describe nothing', () => {
	assert.deepEqual(used('a.ts', 'send({\n  model: "gpt-4o",\n  max_tokens: 100,\n  temperature: 0,\n});\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.py', 'llm = OpenAI(model="gpt-4o", context_window=128000)\n'), ['gpt-4o:1']);
	assert.deepEqual(used('a.ts', 'generate({\n  model: openai("gpt-4o"),\n  schema: z.object({ price: z.number(), cost: 0 }),\n});\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.py', 'create(model="gpt-4o", messages=[{"content": "the price: 3"}])\n'), ['gpt-4o:1']);
	assert.deepEqual(used('a.py', 'def f():\n    model = "gpt-4o"\n    cost = price(model)\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.ts', 'function f() {\n  const model = "gpt-4o";\n  let cost = 0;\n}\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.ts', 'const a = {\n  model: "gpt-4o",\n};\nconst b = {\n  price: 3,\n};\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.json', '{\n  "model": "gpt-4o",\n  "context_window": 128000\n}\n'), ['gpt-4o:2']);
	assert.deepEqual(used('.env', 'MODEL=gpt-4o\nPRICE=9\n'), ['gpt-4o:1']);
	assert.deepEqual(used('a.toml', '[llm]\nmodel = "gpt-4o"\n[billing]\nprice = 10\n'), ['gpt-4o:2']);
	assert.deepEqual(used('a.yaml', 'model: gpt-4o\npricing: standard\n'), ['gpt-4o:1']);
	assert.deepEqual(used('a.yaml', '- model: gpt-4o\n- name: b\n  price: 3\n'), ['gpt-4o:1']);
});

test('a catalogue with one file or folder per model is no call; a lone file named after its model is', () => {
	const paths = ['cost/openai/gpt-4o/endpoints.ts', 'cost/openai/gpt-4.1/endpoints.ts', 'cost/openai/o3.ts', 'app/gpt-4o.ts', 'app/main.ts'];
	const catalogues = cataloguesIn(paths, MODELS);
	const text = 'export const e = {\n  model: "gpt-4o",\n};\n';
	assert.deepEqual([...catalogues].sort(), ['cost/openai/gpt-4.1', 'cost/openai/gpt-4o', 'cost/openai/o3.ts']);
	assert.deepEqual(used(paths[0], text, catalogues), []);
	assert.deepEqual(used('app/gpt-4o.ts', text, catalogues), ['gpt-4o:2']);
	assert.deepEqual(used('cost/openai/index.ts', text, catalogues), ['gpt-4o:2']);
});

test('a client or an application named after a family of models is no catalogue', () => {
	assert.equal(cataloguesIn(['providers/gpt4.ts', 'providers/claude3.ts', 'providers/gemini2.ts'], MODELS).size, 0);
	assert.equal(cataloguesIn(['apps/gpt-4o-chat/a.ts', 'apps/gpt-4.1-live/a.ts', 'apps/o3-artifacts/a.ts'], MODELS).size, 0);
});

test('the platform of Google is the one of the entry, then of the blocks around it', () => {
	const both = 'const all = {\n  "a:google-ai-studio": {\n    model: "gemini-2.5-flash",\n    provider: "google-ai-studio",\n  },\n  "a:vertex": {\n    provider: "vertex",\n    configs: {\n      global: {\n        model: "gemini-2.5-flash",\n      },\n    },\n  },\n};\n';
	assert.deepEqual(used('a.ts', both), ['gemini-2.5-flash:10']);
	assert.deepEqual(used('a.py', 'def a():\n    m = Vertex(model="gemini-2.5-flash", vertexai=True)\n\ndef b():\n    k = env("GOOGLE_API_KEY")\n'), ['gemini-2.5-flash:2']);
});

test('a file that names both platforms, neither around the line, leaves the doubt', () => {
	assert.deepEqual(used('a.py', 'KEY = env("GEMINI_API_KEY")\n\nclass A:\n    def __init__(self):\n        self.c = Client(vertexai=True)\n\n    def ask(self):\n        return self.c.chat(model="gemini-2.5-flash")\n'), []);
	assert.deepEqual(used('a.py', 'def f():\n    if KEY:\n        return chat(model="gemini-2.5-flash")\n    return Client(vertexai=True)\n\nKEY = env("GEMINI_API_KEY")\n'), []);
	assert.deepEqual(used('a.ts', 'const k = GEMINI_API_KEY;\nfunction f() {\n  // vertex, one day\n  const model = "gemini-2.5-flash";\n}\n'), []);
});

test('google-ai-studio is the Gemini API, and Vertex turned off is not Vertex', () => {
	assert.deepEqual(used('a.ts', 'const a = {\n  model: "gemini-2.5-flash",\n  provider: "google-ai-studio",\n};\nconst vertex = 1;\n'), []);
	assert.deepEqual(used('a.py', 'model = "gemini-2.5-flash"\nclient = Client(vertexai=False)\n'), []);
});

test('a condition beside the line or a negated one does not choose the platform, one that holds it does', () => {
	const key = 'k = env("GOOGLE_API_KEY")\n';
	const under = (condition) => used('a.py', `def f(c):\n    ${condition}\n        c.model = "gemini-2.5-flash"\n${key}`);
	assert.deepEqual(used('a.py', `def f(c):\n    c.model = "gemini-2.5-flash"\n    if c.vertexai:\n        g()\n${key}`), []);
	assert.deepEqual(under('if c.vertexai:'), ['gemini-2.5-flash:3']);
	assert.deepEqual(under('if not c.vertexai:'), []);
	assert.deepEqual(used('a.ts', 'const k = GEMINI_API_KEY;\nif (!useVertex) {\n  model = "gemini-2.5-flash";\n}\n'), []);
});

test('a big file is read in little time', () => {
	const start = performance.now();
	used('a.json', `[\n${'  {\n    "model": "gemini-2.5-flash",\n    "note": "vertex or GEMINI_API_KEY"\n  },\n'.repeat(2000)}  {}\n]\n`);
	used('a.ts', `const a:${' '.repeat(100_000)}!\nconst model = "gpt-4o";\n`);
	assert.ok(performance.now() - start < 4000);
});

test('a program or data named as an example is not read, a settings file to copy is', () => {
	for (const path of ['scripts/chat_example.py', 'src/agent-example.ts', 'src/fakeData.ts', 'app/dummy_chat.json', 'tools/web/example.py', 'eval/report_artifacts/run.json', 'src/useStream.test-d.ts']) assert.equal(isRead(path), false, path);
	for (const path of ['.env.example', 'config_example.yaml', 'src/example_store.ts', 'src/fakery/chat.ts', 'apps/chat-artifacts/a.ts']) assert.equal(isRead(path), true, path);
});
