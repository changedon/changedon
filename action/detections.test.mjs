// Each detection alone: lines written by hand, with the false alerts met in public repositories.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameworksIn, isManifest } from './frameworks.mjs';
import { imagesIn, productsOf } from './images.mjs';
import { isRead, modelsIn, runtimesIn } from './references.mjs';
import { endOf, prefixRange, rangeOf } from './versions.mjs';

const OPENAI = { host: 'openai', name: 'x', date: '2027-01-14' };
const MODELS = new Map([['gpt-4o', OPENAI], ['gpt-4', OPENAI], ['gpt-4-turbo', OPENAI], ['whisper-1', OPENAI]]);
const used = (path, text) => modelsIn(path, text, MODELS).used.map((f) => `${f.id}:${f.line}`);

test('a model written in a trace, an answer, a text, a list or a token count is not a call', () => {
	assert.deepEqual(used('server.js', "span.set({\n  'llm.model': 'gpt-4',\n});\n"), []);
	assert.deepEqual(used('server.js', "res.json({\n  response,\n  model: 'gpt-4',\n  usage: { total: 1 },\n});\n"), []);
	assert.deepEqual(used('tool.ts', 'const help = `\n  provider: "gpt-4"\n`;\nconst model = "gpt-4o";\n'), ['gpt-4o:4']);
	assert.deepEqual(used('node.py', 'supported_models = ("gpt-4o", "gpt-4-turbo", "gpt-4")\n'), []);
	assert.deepEqual(used('memory.py', "text = 'Pass a model: Memory(llm=\"gpt-4o\")'\n"), []);
	assert.deepEqual(used('field.py', 'examples=[\n  {"model": "gpt-4o"},\n]\n'), []);
	assert.deepEqual(used('cut.py', 'length = len_tokens(output, "gpt-4")\n'), []);
	assert.deepEqual(used('routes.ts', "requestExample: example(Schema, {\n  model: 'gpt-4o',\n})\n"), []);
	assert.deepEqual(used('copilot.go', 'if matchesPrefix(model, "gpt-4", "gpt-4o") {\n'), []);
	assert.deepEqual(used('trace.rb', "{\n  span_name: 'moderation',\n  model: 'gpt-4o',\n}\n"), []);
	assert.deepEqual(used('models.ts', [1, 2, 3, 4].map((n) => `{ modelName: 'other-${n}' },\n`).join('') + "{ modelName: 'gpt-4o' },\n"), []);
	assert.deepEqual(used('write.py', 'result = write("Hello", deployment_name="gpt-4o")\n'), []);
	assert.deepEqual(used('agent.rs', 'let model = "gpt-4o";\n#[cfg(test)]\nmod tests {\n  let c = p.for_model("gpt-4", w);\n}\n'), ['gpt-4o:1']);
	assert.deepEqual(used('ticket.py', 'metadata = {\n    "title": title,\n    "model": "gpt-4",\n}\n'), []);
	assert.deepEqual(used('Model.php', "enum Model: string\n{\n    case GPT4o = 'gpt-4o';\n}\n"), []);
	assert.deepEqual(used('model.py', 'class Model(str, Enum):\n    GPT_4O = "gpt-4o"\n'), []);
	assert.deepEqual(used('util.go', 'if strings.Contains(p.subType, "gpt-4") || strings.HasPrefix(m, "gpt-4o") {\n  n, err = GetTokenSize("gpt-4", prompt)\n'), []);
	assert.deepEqual(used('images.go', 'names := []string{\n  "a", "gpt-4o", "gpt-4",\n}\n'), []);
	assert.deepEqual(used('ui.rs', 'let warn = preset.model.starts_with("gpt-4o");\nlet ratio = ratio_of("gpt-4o");\n'), []);
	assert.deepEqual(used('plugin.js', 'export default {\n  samples: [\n    {\n      body: {\n        model: "gpt-4o",\n      },\n    },\n  ],\n};\n'), []);
	assert.deepEqual(used('names.py', 'names = {\n    "model-2": "gpt-4o",\n}\n'), []);
	assert.deepEqual(used('session.rs', 'pub const TEST_MODEL: &str = "gpt-4o";\n'), []);
	assert.deepEqual(used('voice.py', '_OPENROUTER_MODEL = "openai/whisper-1"\n'), []);
});

test('a model passed to a call is still read', () => {
	assert.deepEqual(used('a.py', 'reply = chat(prompt, "gpt-4o")\nllm = Client(model="gpt-4o", n=1)\n'), ['gpt-4o:1', 'gpt-4o:2']);
	assert.deepEqual(used('promptfooconfig.yaml', 'providers:\n  - openai:gpt-4o\n'), ['gpt-4o:2']);
});

test('test files are not read under any of their usual names', () => {
	for (const path of ['src/Form.browser.tsx', 'examples/library_e2e/e2e_ingest.py', 'scripts/smoke_server.py', 'src/testUtils.ts', 'sdk/testing.py', 'scripts/mock_openai_server.py', 'releasenotes/notes/a.yaml', 'test.py', 'internal/testutil/helpers.go', 'dotnet/Connectors.OpenAI.UnitTests/Chat.cs', 'src/main/java/ChatModelTest.java', 'scripts/telemetry-smoke.ts']) assert.equal(isRead(path), false, path);
	for (const path of ['src/browser.ts', 'Gemfile', 'web/requirements.txt', 'releases/latest/run.py', 'src/App.csproj']) assert.equal(isRead(path), true, path);
});

const products = (reference) => productsOf(reference).map(({ product, range }) => `${product} ${range.from.join('.')}`);

test('an official image tells its database and its system', () => {
	assert.deepEqual(products('postgres:14-alpine3.18'), ['postgresql 14', 'alpine-linux 3.18']);
	assert.deepEqual(products('public.ecr.aws/docker/library/postgres:13'), ['postgresql 13']);
	assert.deepEqual(products('mirror.gcr.io/library/postgres:13'), ['postgresql 13']);
	assert.deepEqual(products('docker.io/library/mysql:8.0.33'), ['mysql 8.0.33']);
	assert.deepEqual(products('python:3.10-slim-bullseye'), ['debian 11']);
	assert.deepEqual(products('ubuntu:focal'), ['ubuntu 20.4']);
	assert.deepEqual(products('pgvector/pgvector:pg14'), ['postgresql 14']);
	assert.deepEqual(products('debian:12.5'), ['debian 12.5']);
});

test('an image whose version is not certain says nothing', () => {
	for (const reference of ['postgres', 'postgres:latest', 'postgres:16beta1', 'someone/postgres:13', 'ghcr.io/a/redis:6', 'alpine:edge', 'debian:stable-slim', '${IMAGE}', 'postgres:${PG:-13}']) assert.deepEqual(productsOf(reference), [], reference);
});

test('the line of an image is read in a Dockerfile, a compose file and a workflow, not in a comment', () => {
	assert.deepEqual(imagesIn('docker-compose.yml', 'services:\n  db:\n    image: "postgres:14" # main\n    # image: mysql:5.7\n').map((f) => [f.product, f.line]), [['postgresql', 3]]);
	assert.deepEqual(imagesIn('app/Dockerfile', '# FROM debian:10\nFROM --platform=linux/amd64 debian:11 AS b\n').map((f) => [f.product, f.line]), [['debian', 2]]);
	assert.deepEqual(imagesIn('a.js', "image: 'postgres:14'\n"), []);
});

const declared = (path, text) => frameworksIn(path, text).map(({ product, range, line }) => `${product} ${range.from.join('.')}..${range.to.join('.')} :${line}`);

test('a framework is read in its manifest', () => {
	assert.deepEqual(declared('requirements/base.txt', 'django-filter==2.0\nDjango[argon2]==4.2.11 ; python_version > "3.8"\n'), ['django 4.2.11..4.2.12 :2']);
	assert.deepEqual(declared('pyproject.toml', 'dependencies = [\n  "django~=4.2.0",\n]\n'), ['django 4.2.0..4.3 :2']);
	assert.deepEqual(declared('pyproject.toml', 'django = "~4.2"\n'), ['django 4.2..4.3 :1']);
	assert.deepEqual(declared('Gemfile', "gem 'rails', '~> 7.0.4'\n"), ['rails 7.0.4..7.1 :1']);
	assert.deepEqual(declared('package.json', '{\n  "dependencies": {\n    "@angular/core": "^17.1.0"\n  }\n}\n'), ['angular 17.1.0..18 :3']);
	assert.deepEqual(declared('composer.json', '{\n  "require": {\n    "laravel/framework": "^10.10"\n  }\n}\n'), ['laravel 10.10..11 :3']);
	assert.deepEqual(declared('pom.xml', '<parent>\n<artifactId>spring-boot-starter-parent</artifactId>\n<version>2.7.18</version>\n</parent>\n'), ['spring-boot 2.7.18..2.7.19 :3']);
	assert.deepEqual(declared('pom.xml', '<version>2.1.0</version>\n<parent>\n<artifactId>spring-boot-starter-parent</artifactId>\n<version>3.5.0</version>\n</parent>\n'), ['spring-boot 3.5.0..3.5.1 :4']);
	assert.deepEqual(declared('src/B.csproj', '<!--\n<TargetFramework>net6.0</TargetFramework>\n-->\n<TargetFramework>net8.0</TargetFramework>\n'), ['dotnet 8..9 :4']);
	assert.deepEqual(declared('build.gradle.kts', 'id("org.springframework.boot") version "3.1.0"\n'), ['spring-boot 3.1.0..3.1.1 :1']);
	assert.deepEqual(declared('src/A.csproj', '<TargetFramework>net6.0</TargetFramework>\n'), ['dotnet 6..7 :1']);
});

test('a very long line costs nothing', () => {
	const start = Date.now();
	const line = ' '.repeat(200_000);
	for (const path of ['requirements.txt', 'pyproject.toml', 'build.gradle', 'pom.xml', 'a.csproj']) frameworksIn(path, line);
	imagesIn('Dockerfile', `FROM ${line}`);
	imagesIn('a.yml', line);
	assert.ok(Date.now() - start < 500);
});

test('an open, several or unreadable version says nothing', () => {
	assert.deepEqual(declared('requirements.txt', 'Django>=3.2\nDjango\n# Django==3.2\n'), []);
	assert.deepEqual(declared('src/A.csproj', '<TargetFrameworks>net6.0;net8.0</TargetFrameworks>\n<TargetFramework>netstandard2.0</TargetFramework>\n<TargetFramework>net48</TargetFramework>\n'), []);
	assert.deepEqual(declared('package.json', '{ "peerDependencies": { "@angular/core": "^17.0.0" } }'), []);
	assert.deepEqual(declared('package.json', 'not json'), []);
	for (const written of ['', '*', 'latest', '^10 || ^11', '>=4.2', '<5', 'workspace:*', '>=5 <4']) assert.equal(rangeOf(written), null, written);
	assert.equal(isManifest('Gemfile.lock'), false);
});

test('several cycles are told only when the last of them has ended', () => {
	const cycles = new Map([['4.4', '2024-02-29'], ['4.2', '2023-04-30'], ['7.0', '2027-08-31'], ['7.3', '2024-10-02'], ['26.10', null]]);
	const end = (version) => endOf(prefixRange(version), cycles, '2026-12-28');
	assert.deepEqual(end('4'), { cycles: ['4.2', '4.4'], date: '2024-02-29' });
	assert.deepEqual(end('4.4.1'), { cycles: ['4.4'], date: '2024-02-29' });
	assert.deepEqual(end('7.0'), { cycles: ['7.0'], date: '2027-08-31' });
	assert.equal(end('7'), null);
	assert.equal(endOf(prefixRange('12'), new Map([['12.0', '2027-02-01']]), '2026-12-28'), null);
	assert.equal(end('26.10'), null);
	assert.equal(end('99'), null);
});

test('a model called at the address of someone else has no date here', () => {
	const file = (address) => `static options = {\n  model: "gpt-4o",\n  apiBase: "${address}",\n};\n`;
	assert.deepEqual(used('a.ts', file('https://api.router.example.ai/v1/')), []);
	assert.deepEqual(used('a.ts', file('https://api.openai.com/v1/')), ['gpt-4o:2']);
});

test('recorded exchanges, seeds, samples and a runtime without its version say nothing', () => {
	const models = new Map([['gpt-4o', { host: 'openai', date: '2027-01-14' }]]);
	const used = (name, text) => modelsIn(name, text, models).used.length;
	assert.equal(used('a.json', '{ "model": "gpt-4o" }\n'), 1);
	assert.equal(used('a.json', '{ "model": "gpt-4o",\n\n\n\n\n\n\n "messages": [{ "role": "user" }] }\n'), 0);
	for (const name of ['db/seeders/a.ts', 'data/framework-traces/a.json', 'src/a.clienttest.tsx', 'samples/a.py']) assert.equal(isRead(name), false, name);
	for (const name of ['src/latest.ts', 'config.latest.json', 'src/model.contest.ts']) assert.equal(isRead(name), true, name);
	assert.equal(used('a.json', '{ "model": "gpt-4o", "max_output_tokens": 5 }\n'), 1);
	assert.equal(used('a.cs', 'static string M = "gpt-4o";\n'.repeat(20000)), 0);
	assert.equal(used('a.cs', ['A', 'B', 'C'].map((n) => `static string Model${n} = "gpt-4o";\n`).join('')), 0);
	assert.equal(used('a.cs', 'static string Model = "gpt-4o";\n'), 1);
	assert.deepEqual(runtimesIn('Pulumi.yaml', 'runtime: nodejs\n'), []);
	assert.deepEqual(runtimesIn('a.ts', "const t = {\n  sampleData: {\n    Runtime: 'nodejs20.x',\n  },\n};\n"), []);
	assert.equal(runtimesIn('a.yaml', 'Runtime: nodejs20.x\n').length, 1);
});
