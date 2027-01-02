# The GitHub action

This GitHub action keeps the public facts written in your repository true.

A public fact is anything your code copied from a publisher who can change it: a rate, an amount, a date, a list, the name of an AI model or its price. It also knows the versions of runtimes, systems, databases and frameworks. When the publisher changes one, or gives the day it will, the action tells you the file and line, the old, the new, the day, the publisher and a proof page.

On the GitHub Marketplace: [ChangedOn public facts](https://github.com/marketplace/actions/changedon-public-facts).

- The workflow, [with issues alone](#the-workflow) or [with pull requests too](#the-workflow-with-pull-requests)
- What it reads: [facts known by their name](#facts-known-by-their-name), [a mark on a value](#mark-a-fact), [a page online](#read-a-page-online), [a mark on a list](#mark-a-list), [a whole register](#follow-a-whole-register)
- [Automatic merge](#let-it-merge-by-itself)
- [What is left as it is](#what-is-left-as-it-is)
- [What leaves the runner](#what-leaves-the-runner) and [when something goes wrong](#when-something-goes-wrong)
- [Inputs](#inputs), [permissions](#permissions), [versions](#versions), [a badge](badge.md)
- [GitLab, Jenkins and the command line](#anywhere-else), [other tools](#other-tools)

## The workflow

```yaml
# .github/workflows/public-facts.yml
on:
  schedule:
    - cron: "40 9 * * 1"
  workflow_dispatch:
permissions:
  contents: read
  issues: write
concurrency: public-facts
jobs:
  public-facts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: changedon/changedon@v1.0.6
```

The issues are on from the first run. The [pull requests](#mark-a-fact) need `pull-request: true` in version 1.0.6, and only the permissions in the version after it. The [automatic merge](#let-it-merge-by-itself) is off until you turn it on.

- **A name needs nothing.** `gpt-4o`, `node:22` or `postgres:13` is known on sight. Someone has to choose what replaces it, so it comes as an issue.
- **A number needs a mark**, because it does not say what it is: `const SMIC = 12.31; // changedon: fr-smic-hourly-gross`. The correction is certain, so it comes as a pull request with [the workflow that allows them](#the-workflow-with-pull-requests), and in the job summary without.
- **Nothing to tell, nothing opened.** What is not certain is left as it is, and the job summary says why.

### The workflow with pull requests

```yaml
# .github/workflows/public-facts.yml
on:
  schedule:
    - cron: "40 9 * * 1"
  workflow_dispatch:
permissions:
  contents: write
  issues: write
  pull-requests: write
concurrency: public-facts
jobs:
  public-facts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: changedon/changedon@v1.0.6
        with:
          pull-request: true
```

Then tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General, of the organization too when there is one.

## Facts known by their name

| In your repository | Read from |
| --- | --- |
| OpenAI and Claude model identifiers in code and configuration | [OpenAI](https://changedon.com/ia-retraits-modeles-openai/), [Claude](https://changedon.com/ia-retraits-modeles-claude/) |
| Gemini, Veo and embedding identifiers in files that call Vertex AI | [Google Cloud](https://changedon.com/ia-google-cloud-retraits/) |
| Node.js: `engines`, `.nvmrc`, `.node-version`, `node-version` in workflows | [Node.js](https://changedon.com/fin-support-nodejs/) |
| Python: `.python-version`, `python-version` in workflows | [Python](https://changedon.com/fin-support-python/) |
| `FROM` in Dockerfiles: node, python, golang, ruby, dotnet | [end of life dates](https://changedon.com/topics/software-end-of-life/) |
| Alpine, Debian and Ubuntu, by the image or the end of its tag (`python:3.11-slim-bullseye` is Debian 11) | the same |
| PostgreSQL, MySQL, MariaDB, Redis and MongoDB images in Dockerfiles, compose files and workflows | the same |
| Django, Rails, Angular, Laravel, Spring Boot and .NET in their manifests | the same |
| AWS Lambda runtimes, by the day AWS deprecates them | [AWS Lambda](https://changedon.com/fin-support-aws-lambda/) |
| GitHub runner images in `runs-on` and its matrix (`ubuntu-22.04`), and `using: node20` in an `action.yml`, in the version after 1.0.6 | [runner images](https://changedon.com/fin-support-github-runners-editeur/), [Node.js of actions](https://changedon.com/fin-support-github-actions-node-editeur/) |
| Kubernetes versions of Amazon EKS and Azure Kubernetes Service, in Terraform, eksctl, CloudFormation and CDK, in the version after 1.0.6 | [EKS](https://changedon.com/fin-support-amazon-eks-editeur/), [AKS](https://changedon.com/fin-support-azure-kubernetes-service/) |
| Runtimes of Google Cloud functions, App Engine and Azure Functions, in Terraform, Bicep and deploy commands, in the version after 1.0.6 | [Google Cloud functions](https://changedon.com/fin-support-google-cloud-functions-editeur/), [App Engine](https://changedon.com/fin-support-google-app-engine-editeur/), [Azure Functions](https://changedon.com/fin-support-azure-functions-editeur/) |
| Versions of the GitHub REST API (`X-GitHub-Api-Version`) and of the Google Ads API, in the version after 1.0.6 | [GitHub](https://changedon.com/fin-support-github-rest-api-editeur/), [Google Ads](https://changedon.com/google-ads-abandons/) |
| Prices of the OpenAI, Claude and Gemini models called | [models.dev](https://changedon.com/ia-modeles-models-dev/), when [LiteLLM](https://changedon.com/ia-prix-modeles-litellm/) gives the same new price |

For an end, the issue opens 180 days before. When the publisher gives a month or a quarter and no day, the issue says that period, and the days count to its last day. For a price, it opens when the model costs more since one of the last 30 days; a price that falls, or that rises on one side and falls on the other, is not told. There is one issue per fact, whatever the number of files, and never a second one. When the publisher moves the day, the open issue is corrected and a comment gives both days. In the version after 1.0.6, the issue of an end is closed once the last commit of the default branch no longer holds the name in the files it lists; in doubt it stays open, and one you open again is left to you.

## Mark a fact

A number needs a comment that names it, on its line or alone on the line before:

```js
const SMIC = 12.31; // changedon: fr-smic-hourly-gross
```

The correction is in the job summary, or in a pull request with `pull-request: true`. [Mark a value](mark-a-value.md): each kind of file, the references, and when nothing is written. For the values most often written in code: [keep a value up to date](keep/README.md).

## Read a page online

The number a visitor reads can differ from the one in your code: a page built last month, a text kept in a database. Give the addresses in `url`, and mark the value in the page, on its element:

```html
<strong data-changedon="fr-smic-hourly-gross">12,31 €</strong>
```

```yaml
        with:
          url: https://example.com/smic
```

A comment `<!-- changedon: fr-smic-hourly-gross -->` alone on the line before works too, when the page keeps its lines and its comments. A value that is no longer the one in force, or that is announced to change, opens an issue with the address, the old and the new value, the day and the proof. Never a pull request: the page does not say which file holds its number. The same mark in a file of your repository does open one: [mark a value](mark-a-value.md#in-the-version-after-106). A page that does not answer, or a value changedon.com could not confirm today, is written "Not read" in the summary: neither right nor wrong. Ten pages at most, https only, after `actions/checkout`. In the version after 1.0.6.

## Mark a list

The same comment opens the list and `changedon: end` closes it. Six lists, among them AI crawlers, public holidays and VAT rates: [mark a list](mark-a-list.md).

## Follow a whole register

With `source: amf-psan`, the action follows that register instead of your repository, and opens an issue when it changes: [follow a register](follow-a-register.md).

## Let it merge by itself

Off by default. With `automerge: true`, the pull request of a marked value or list merges by itself when its checks are green and three other conditions hold: [automatic merge](automatic-merge.md).

## What is left as it is

The job summary lists the retired models it saw and did not tell, with the reason:

- the date holds for another platform: Azure, Bedrock, OpenRouter, or the Gemini API when only Google Cloud gives a date
- the date holds for one version of the model and the code names another
- the publisher gives an earliest day ("not sooner than") and has announced no retirement
- the identifier is in a price table, a menu, a type, a comparison, a token counter, a trace, a comment or an example
- in code, the line does not say that it is a model called

Tests, documentation, lock files and files over 1 MB are not searched for names, nor, in the version after 1.0.6, folders of examples, tutorials, templates of a marketplace and evaluations; a marked value in a Markdown file is read. Files over 1 MB, binary files, and JSON files in a folder of more than 500 of them, unless one holds a `changedon:` mark, are not read: the log and the job summary tell how many. An open range such as `>=20` and a matrix of versions are not told. A version that covers several releases, such as `mongo:6`, is told once all of them have ended. Mistral models are not covered: no list kept here dates them.

Measured on 28 December 2026 on three public repositories the rules had not been tuned on (FastGPT, LibreChat and postiz-app): 11 facts told, 10 right, 1 wrong. The four rounds before, on other repositories, gave 7 of 16, 9 of 9, 12 of 14 and 6 of 6, and most of the causes found were corrected. No price of these three publishers has changed since ChangedOn started keeping them, on 19 December 2026: the price issue was tried on made-up rises only.

## What leaves the runner

The files are read on the runner. These requests go out, and no other:

- To `https://changedon.com/api/v1/`: the names of public lists, the references you wrote in your marks, and the version of the action. One list is read per product found, so a request for `fin-support-django` tells that some repository names Django. Never a file, a path, a line, a value you hold, a secret, or the name of the repository. As with any request, the server sees the IP address of the runner.
- To each address you gave in `url`, one request that reads the page, with the version of the action and nothing else.
- To the API of GitHub, with the token of the job, to list and open the issues and the pull requests. The token goes nowhere else and is not written in the log.

The job log and the job summary hold the findings: path, line, old and new value. In a public repository they are public, as the repository is.

## When something goes wrong

- changedon.com does not answer, or refuses: a warning, and the job stays green. What was read is still told, and the summary never says that all is well. `fail-on-error: true` fails the job instead.
- A page given in `url` does not answer, or holds no mark: a warning, the job stays green, and nothing is said of its values. `fail-on-error: true` fails the job instead.
- An input that cannot be read, no checkout, or a permission missing to open what you asked for: the job fails and says what to change.
- Each request to changedon.com is given up after 30 seconds.

## Inputs

None is required.

| Input | Default | |
| --- | --- | --- |
| `within` | `180` | Days before the end of a fact known by its name, 0 to 730. |
| `ignore` | | Paths not to read, separated by commas or new lines: a folder, a file, or a pattern with `*` and `**`. |
| `issue` | `true` | `false` writes the job summary only: no issue, no pull request. |
| `pull-request` | `auto` | A pull request for each marked fact that changed. With `auto`, it opens when the job has [the permissions](#permissions), and the job summary shows the correction otherwise. `true` fails the job when a permission lacks. `false` opens none. In version 1.0.6, the default is `false`. |
| `dry-run` | `false` | `true` shows the findings in the job summary and opens, closes or changes nothing. |
| `automerge` | `false` | `true` lets these pull requests [merge by themselves](#let-it-merge-by-itself) when four conditions hold. |
| `automerge-days` | `2` | Days in a row the same value must be read at the publisher, 1 to 30. |
| `automerge-max-gap` | `20` | Widest gap with the old value, in percent, 0 to 100. |
| `fail-on-change` | `false` | Fails the job when there is something to tell. |
| `fail-on-error` | `false` | Fails the job when changedon.com could not be read. |
| `agent-rules` | `false` | `true` opens one pull request that adds [the rule for coding agents](coding-agents.md#a-rule-in-your-repository) to `AGENTS.md` or `CLAUDE.md`. Needs `pull-request: true`. In the version after 1.0.6. |
| `attribution` | `true` | `false` removes the last line of the issues and pull requests, which names the action and links to it. |
| `token` | the token of the job | Opens the issues and the pull requests. |
| `url` | | Pages online to read as well, 10 at most. See [Read a page online](#read-a-page-online). In the version after 1.0.6. |
| `source` | | Registers to follow instead of the facts of your repository, 10 at most. See [Follow a whole register](#follow-a-whole-register). |
| `days` | `1` | With `source`: how many days back to look, 1 to 30. |

An input that takes `true` or `false` refuses any other word, in the version after 1.0.6.

Outputs: `changed` (`true` or `false`) and `changes`, a JSON list with one form for every fact: `fact`, `name`, `publisher`, `old`, `new`, `from`, `before` and `next` (in the version after 1.0.6), `page`, `proof`, `gesture` (`issue` or `pull request`) and `places` (`path`, `line`).

## Permissions

| What you use | Permissions of the job |
| --- | --- |
| The job summary alone: `dry-run: true` or `issue: false` | `contents: read` |
| Issues, the default | `contents: read`, `issues: write` |
| Pull requests too | `contents: write`, `issues: write`, `pull-requests: write` |

An issue is recognised by the label `changedon` and a hidden mark in its text, a pull request by its branch: keep them, and the same fact is never opened twice. Two runs at the same moment could each open one, so give the workflow a [concurrency group](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), as in the example at the top.

## Versions

What each one changes: [CHANGELOG.md](../CHANGELOG.md).

Releases follow [semantic versioning](https://semver.org). An input, an output or a default that changes in a way that breaks a workflow comes with a new major version.

| You write | You get |
| --- | --- |
| `v1` | The latest published version 1.x.y. The tag moves at each release, never to a version 2 |
| A full version, as in the examples | That version. Published after 28 December 2026, it is [immutable](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases): its tag cannot move |
| A full commit SHA | That commit. GitHub advises this one; Dependabot and Renovate raise it |

The action installs nothing and calls no other action: it is the JavaScript of [action/](../action/) and [client/](../client/), run by the Node.js of the runner, version 18.11 or later.

## Anywhere else

`npx --yes changedon check` does the same reading with no GitHub in it: [GitLab, Jenkins and the command line](other-ci.md).

## Other tools

- AI models alone: [model-eol](https://github.com/thossullivan/model-eol) opens issues and pull requests, and [Sunset](https://github.com/AppliedBenchmark/sunset) covers more platforms, Azure, Bedrock and Mistral among them.
- Versions of packages and images: [Renovate](https://docs.renovatebot.com/) and [Dependabot](https://docs.github.com/en/code-security/dependabot) raise them.
- Values: Renovate can read changedon.com through a [custom datasource](https://docs.renovatebot.com/modules/datasource/custom/) and a [regex manager](https://docs.renovatebot.com/modules/manager/regex/) that you write, and so can [updatecli](https://www.updatecli.io/). Renovate compares versions: tried with 45.57.0 on 28 December 2026, it proposed a rate that rose, stayed silent on one that fell, and wrote `12.51` in place of `12,31`.
