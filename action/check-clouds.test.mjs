// The clouds and the CI machines, one form per line of the test, with what looks like one and is not.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runtimeDates } from '../client/src/check/calendar.mjs';
import { cloudsIn } from '../client/src/check/clouds.mjs';
import { runtimesIn } from '../client/src/check/references.mjs';

const read = (path, ...lines) => cloudsIn(path, lines.join('\n')).map((f) => `${f.product} ${f.cycle}:${f.line}`);
const WORKFLOW = '.github/workflows/ci.yml';

test('a machine of GitHub is read in runs-on, alone or in a list, with its variants', () => {
	assert.deepEqual(read(WORKFLOW, 'jobs:', '  a:', '    runs-on: ubuntu-22.04 # old', '  b:', '    runs-on: [ "macos-15-xlarge" ]', '  c:', '    runs-on:', '      - windows-2022', '    steps: []'), ['github-runners ubuntu-22.04:3', 'github-runners macos-15:5', 'github-runners windows-2022:8']);
	assert.deepEqual(read(WORKFLOW, "    runs-on: 'ubuntu-22.04-arm'"), ['github-runners ubuntu-22.04:1']);
});

test('a machine is read in the matrix key that runs-on names, and in no other', () => {
	const matrix = ['    runs-on: ${{ matrix.os }}', '    strategy:', '      matrix:', '        os: [ubuntu-22.04, macos-15]', '        image: [ubuntu-20.04]', '        include:', '          - os: windows-2022', '            node: 22', '        exclude:', '          - node: 20', '            os: macos-14', '          - os: macos-14'];
	assert.deepEqual(read(WORKFLOW, ...matrix), ['github-runners ubuntu-22.04:4', 'github-runners macos-15:4', 'github-runners windows-2022:7']);
	assert.deepEqual(read(WORKFLOW, '    runs-on: ${{ matrix.target.runner }}', '      matrix:', '        target:', '          - name: linux', '            runner: ubuntu-22.04'), ['github-runners ubuntu-22.04:5']);
	assert.deepEqual(read(WORKFLOW, '    runs-on: ${{ matrix.os }}', '        os:', '        - ubuntu-22.04', '        - ubuntu-latest', '        node: [20]'), ['github-runners ubuntu-22.04:3']);
});

test('a label that is not a machine of GitHub says nothing', () => {
	for (const line of ['runs-on: ubuntu-latest', 'runs-on: [self-hosted, ubuntu-22.04]', 'runs-on: ubuntu-22.04-16core', 'runs-on: buildjet-4vcpu-ubuntu-2204', '# runs-on: ubuntu-22.04', "if: matrix.os == 'ubuntu-22.04'", 'name: ubuntu-22.04', 'runs-on: ${{ inputs.os }}']) assert.deepEqual(read(WORKFLOW, `    ${line}`), [], line);
	assert.deepEqual(read('ci/pipeline.yml', 'runs-on: ubuntu-22.04'), []);
});

test('an EKS cluster is read in Terraform, eksctl, CloudFormation and the CDK', () => {
	assert.deepEqual(read('main.tf', 'resource "aws_eks_cluster" "a" {', '  name    = "x"', '  version = "1.33"', '  vpc_config {', '    version = "1.30"', '  }', '}', 'resource "helm_release" "b" {', '  version = "1.32"', '}'), ['amazon-eks 1.33:3']);
	assert.deepEqual(read('main.tf', 'module "eks" {', '  source  = "terraform-aws-modules/eks/aws"', '  version = "1.20"', '  cluster_version = "1.34"', '}', 'module "own" {', '  source = "./eks"', '  cluster_version = "1.34"', '}'), ['amazon-eks 1.34:4']);
	assert.deepEqual(read('cluster.yaml', 'apiVersion: eksctl.io/v1alpha5', 'kind: ClusterConfig', 'metadata:', '  name: x', '  version: "1.33"', 'addons:', '  - name: coredns', '    version: "1.11"'), ['amazon-eks 1.33:5']);
	assert.deepEqual(read('stack.yml', 'Resources:', '  Cluster:', '    Type: AWS::EKS::Cluster', '    Properties:', "      Version: '1.33'", '  Other:', '    Properties:', "      Version: '1.30'"), ['amazon-eks 1.33:5']);
	assert.deepEqual(read('stack.ts', '  version: eks.KubernetesVersion.V1_33,', '  // version: eks.KubernetesVersion.V1_30,'), ['amazon-eks 1.33:1']);
});

test('an AKS cluster is read in Terraform, a version held in a variable is not', () => {
	assert.deepEqual(read('aks.tf', 'resource "azurerm_kubernetes_cluster" "a" {', '  kubernetes_version = "1.34.2"', '}'), ['azure-kubernetes-service 1.34:2']);
	assert.deepEqual(read('aks.tf', 'resource "azurerm_kubernetes_cluster" "a" {', '  kubernetes_version = var.kubernetes_version', '}', 'variable "kubernetes_version" {', '  default = "1.34"', '}'), []);
});

test('a Google runtime is read in Terraform, firebase.json, gcloud and app.yaml', () => {
	assert.deepEqual(read('f.tf', 'resource "google_cloudfunctions2_function" "f" {', '  build_config {', '    runtime = "nodejs22"', '  }', '}', 'resource "google_cloudfunctions_function" "g" {', '  runtime = "python312"', '}'), ['google-cloud-functions nodejs22:3', 'google-cloud-functions python312:7']);
	assert.deepEqual(read('firebase.json', '{ "functions": {', '    "runtime": "nodejs22"', '} }'), ['google-cloud-functions nodejs22:2']);
	assert.deepEqual(read('deploy.sh', 'gcloud functions deploy f \\', '  --runtime nodejs22 \\', '  --trigger-http', 'gcloud run deploy --runtime nodejs20'), ['google-cloud-functions nodejs22:2']);
	assert.deepEqual(read('app.yaml', 'runtime: python312', 'handlers:', '  - runtime: python39'), ['google-app-engine python312:1']);
	assert.deepEqual(read('app.yaml', 'runtime: php82', 'env: flex'), []);
	assert.deepEqual(read('app.yaml', 'runtime: nodejs22', 'env: standard'), ['google-app-engine nodejs22:1']);
	assert.deepEqual(read('template.yaml', 'runtime: python312'), []);
});

test('a runtime of Google is not one of AWS Lambda, whose names it shares for Java and .NET', () => {
	assert.deepEqual(runtimesIn('app.yaml', 'runtime: java17\n').map((f) => f.product), ['google-app-engine']);
	assert.deepEqual(runtimesIn('template.yaml', '      Runtime: java17\n').map((f) => f.product), ['aws-lambda']);
});

function served(answers) {
	const asked = [];
	const fetch = async (address) => {
		const url = new URL(address);
		asked.push(url);
		return { ok: true, status: 200, json: async () => ({ result: answers[url.pathname.split('/').at(-1)] }) };
	};
	return { fetch, asked };
}

test('the day comes from the publisher, the relay only fills the versions it no longer lists', async () => {
	const { fetch, asked } = served({
		get_source_rows: { readable: true, columns: ['name', 'eolFrom'], rows: [['1.30', '2025-07-23'], ['1.34', '2026-12-01']], proof: null, next_offset: null },
		list_scheduled_changes: { scheduled: [{ id: '1.34', date: '2026-12-02', precision: 'day' }, { id: '1.38', date: '2028-03', precision: 'month', last_day: '2028-03-31' }], sources_not_read: [], next_offset: null }
	});
	const dates = await runtimeDates('amazon-eks', { fetch });
	assert.deepEqual([...dates].map(([cycle, d]) => [cycle, d.date, d.publisher]), [['1.30', '2025-07-23', 'endoflife.date'], ['1.34', '2026-12-02', 'Amazon Web Services'], ['1.38', '2028-03-31', 'Amazon Web Services']]);
	assert.deepEqual(dates.get('1.38').period, { from: '2028-03', precision: 'month' });
	assert.equal(asked[1].searchParams.get('kind'), 'end_of_life');
});

test('a source that cannot be read is an error, never an empty list', async () => {
	const { fetch } = served({ list_scheduled_changes: { scheduled: [], sources_not_read: [{ source: 'fin-support-github-runners-editeur' }], next_offset: null } });
	await assert.rejects(runtimeDates('github-runners', { fetch }), /cannot be read today/);
});

test('an Azure function app is read in Terraform, a web app is not', () => {
	assert.deepEqual(read('f.tf', 'resource "azurerm_linux_function_app" "a" {', '  site_config {', '    application_stack {', '      python_version = "3.11"', '    }', '  }', '}', 'resource "azurerm_linux_web_app" "b" {', '  site_config {', '    application_stack {', '      python_version = "3.11"', '    }', '  }', '}'), ['azure-functions python3.11:4']);
	assert.deepEqual(read('f.tf', 'resource "azurerm_windows_function_app" "a" {', '      node_version = "~22"', '}', 'resource "azurerm_windows_function_app" "b" {', '      dotnet_version = "v10.0"', '      java_version = "1.8"', '      node_version = var.node', '}'), ['azure-functions node22:2', 'azure-functions dotnet10:5', 'azure-functions java8:6']);
	assert.deepEqual(read('f.tf', 'resource "azurerm_function_app_flex_consumption" "a" {', '  runtime_name    = "node"', '  runtime_version = "22"', '}'), ['azure-functions node22:3']);
});

test('an Azure function app is read in Bicep by its kind, and in the az command', () => {
	const bicep = (kind) => ["resource f 'Microsoft.Web/sites@2024-04-01' = {", `  kind: '${kind}'`, '  properties: {', '    siteConfig: {', "      linuxFxVersion: 'Python|3.11'", '    }', '  }', '}'];
	assert.deepEqual(read('f.bicep', ...bicep('functionapp,linux')), ['azure-functions python3.11:5']);
	assert.deepEqual(read('f.bicep', ...bicep('app,linux')), []);
	assert.deepEqual(read('f.bicep', "resource f 'Microsoft.Web/sites@2024-04-01' = {", "  kind: 'functionapp,linux'", '  properties: {', '    functionAppConfig: {', '      runtime: {', "        name: 'node'", "        version: '22'", '      }', '    }', '  }', '}'), ['azure-functions node22:7']);
	assert.deepEqual(read('deploy.sh', 'az functionapp create -n x \\', '  --runtime-version 22 \\', '  --runtime node', 'az webapp create --runtime "NODE:22-lts"'), ['azure-functions node22:2']);
	assert.deepEqual(read('deploy.sh', 'az functionapp create --runtime node --runtime-version $V'), []);
});

test('the Node.js of an action is read in its own file only', () => {
	assert.deepEqual(read('action.yml', 'runs:', "  using: 'node20'", '  main: dist/index.js'), ['github-actions-node node20:2']);
	assert.deepEqual(read('sub/action.yaml', 'runs:', '  using: composite'), []);
	assert.deepEqual(read('.github/workflows/ci.yml', '  using: node20'), []);
});
