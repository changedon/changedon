# The GitHub action

This GitHub action keeps the public facts written in your repository true.

A public fact is anything your code copied from a publisher who can change it: a rate, an amount, a date, a list, the name of an AI model or its price. It also knows the versions of runtimes, systems, databases and frameworks. When the publisher changes one, or gives the day it will, the action tells you the file and line, the old, the new, the day, the publisher and a proof page.

On the GitHub Marketplace: [ChangedOn public facts](https://github.com/marketplace/actions/changedon-public-facts).

- The workflow, [with issues alone](#the-workflow) or [with pull requests too](#the-workflow-with-pull-requests)
- What it reads: [facts known by their name](#facts-known-by-their-name), [a mark on a value](#mark-a-fact), [a mark on a list](#mark-a-list), [a whole register](#follow-a-whole-register)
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
      - uses: changedon/changedon@v1.0.3
```

The issues are on from the first run. The [pull requests](#mark-a-fact) and the [automatic merge](#let-it-merge-by-itself) are off until you turn them on.

- **A name needs nothing.** `gpt-4o`, `node:22` or `postgres:13` is known on sight. Someone has to choose what replaces it, so it comes as an issue.
- **A number needs a mark**, because it does not say what it is: `const SMIC = 12.31; // changedon: fr-smic-hourly-gross`. The correction is certain, so it comes as a pull request once you [turn them on](#mark-a-fact), and in the job summary until then.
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
      - uses: changedon/changedon@v1.0.3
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
| Prices of the OpenAI, Claude and Gemini models called | [models.dev](https://changedon.com/ia-modeles-models-dev/), when [LiteLLM](https://changedon.com/ia-prix-modeles-litellm/) gives the same new price |

For an end, the issue opens 180 days before. When the publisher gives a month or a quarter and no day, the issue says that period, and the days count to its last day. For a price, it opens when the model costs more since one of the last 30 days; a price that falls, or that rises on one side and falls on the other, is not told. There is one issue per fact, whatever the number of files, and never a second one. When the publisher moves the day, the open issue is corrected and a comment gives both days. In the version after 1.0.3, the issue of an end is closed once the last commit of the default branch no longer holds the name in the files it lists; in doubt it stays open, and one you open again is left to you.

## Mark a fact

The mark goes in a comment, on the line of the value or alone on the line before:

| File | Mark |
| --- | --- |
| JavaScript, TypeScript | `// changedon: ecb-deposit-facility-rate` or `/* ... */` |
| Python, YAML | `# changedon: gb-minimum-wage` |
| HTML, Markdown | `<!-- changedon: fr-aah-maximum -->` |
| JSON | a file `rates.changedon.json` next to `rates.json`: `{ "/ecb/deposit": "ecb-deposit-facility-rate" }`, each key a [JSON pointer](https://www.rfc-editor.org/rfc/rfc6901) |

| Reference | What is written |
| --- | --- |
| `gb-minimum-wage` | the value in force; `npx -y changedon check_reference_value reference="minimum wage"` finds the code |
| `gb-minimum-wage:since` | the day it runs from |
| `eu-jo-entrees-en-vigueur/32026R2694` | the day a published EU act enters into force, by its CELEX number: a row of [list_scheduled_changes](https://changedon.com/api/v1/list_scheduled_changes?source=eu-jo-entrees-en-vigueur), as `source/id` |

A value announced for a later day comes as a draft pull request that names the day. The draft is ready for review from that day on. When the publisher moves the day, the pull request follows, unless you added a commit to it: you can work on its branch. In the version after 1.0.3, a pull request that conflicts with the default branch, or that lacks a mark added since, is written again under the same condition.

The number keeps its form: `1 033,32 €` becomes `1 041,59 €`, and `1_033.32` becomes `1_041.59`. Nothing is written, and the job summary says why, when:

- the reference is unknown, or its value could not be read at the publisher
- the date comes from a list that repeats what publishers say, such as endoflife.date
- the line holds several numbers or several dates
- the value is rounded, in another unit, or more than twice or less than half the one in force (cents, a rate written 0.025)
- the number is not the whole value: an argument, a factor, an index, a version, part of an address
- the line names another currency or a scale, such as thousands
- the file holds a whole number and does not show how it writes decimals
- the mark is in a workflow file, which the token of a workflow cannot change

Pull requests are off by default: the job summary shows each correction. To have them opened, use [the workflow with pull requests](#the-workflow-with-pull-requests): it gives the job the permissions and sets `pull-request: true`.

The run must be on the last commit of the default branch.

GitHub holds your workflows on a pull request opened with the default token until someone approves them. To have your checks run on it, give `token` a token of your own.

It never writes on your default branch by itself: only a pull request does, yours to merge unless you turn on [automerge](#let-it-merge-by-itself). It touches nothing without a mark. A pull request or an issue you close is not opened again for the same change.

In the version after 1.0.3, a pull request also gives the value before and the next one when the publisher has dated it: `12.71` since 2026-04-01; before: `12.21`; next: `13.21` from 2027-04-01. It takes the label `changedon`, as the issues do: `is:open label:changedon user:<you>` in the search of GitHub lists all that is open in your repositories. For reviewers, GitHub reads your [CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) file. With the default token, GitHub signs the commits.

In the version after 1.0.3: right before it writes, the action asks for the value again, and writes one only when `state` in the answer is `confirmed` (two official sources) or `single_source` (one official source, read twice). A value still waiting for its second read is told in the job summary, not written.

Template repository, with a pull request and a draft it opened: [marked-value-update](https://github.com/changedon/marked-value-update).

## Mark a list

A list takes the same mark, and a second one where it ends:

```
# changedon: ai-robots
User-agent: CCBot
User-agent: GPTBot
# changedon: end
```

The pull request adds the missing items and takes out those that are gone, written as the lines already there. It names them.

| Name | List |
| --- | --- |
| `ai-robots` | [AI crawlers and agents](https://changedon.com/ia-robots-liste/), over 200 names |
| `googlebot-ip-ranges` | [Googlebot IP ranges](https://changedon.com/google-googlebot-plages-ip/), IPv4 or IPv6 alone when your list holds one of them |
| `top-level-domains` | [Top-level domains](https://changedon.com/iana-domaines-premier-niveau/) |
| `public-holidays-fr/2027` | [Public holidays in metropolitan France](https://changedon.com/fr-jours-feries/), for the year given |
| `public-holidays-england-and-wales/2027` | [Bank holidays in England and Wales](https://changedon.com/uk-jours-feries/), for the year given |
| `eu-standard-vat-rates` | [Standard VAT rates of the EU](https://changedon.com/ue-taux-tva-27-pays/), one country code and one rate per line: only a rate is corrected |

A list is not read in a Markdown file. A list is left as it is, and the job summary says why, when it is not one item per line all written the same way, when it has a single item, when items without quotes are followed by a word, or when more than half of its items are not in the list of the publisher.

The IP ranges of OpenAI, Anthropic and Perplexity are not offered: their terms do not let ChangedOn hand them out.

## Follow a whole register

With `source`, the action follows registers instead of your repository, and opens an issue when one changes. Run it every day, or give `days` the interval of your schedule:

```yaml
- uses: changedon/changedon@v1.0.3
  with:
    source: amf-psan
```

## Let it merge by itself

Off by default. With `automerge: true`, the pull request of a marked value or list merges by itself when the four hold:

1. The source is read at the publisher itself, not at a site that repeats it.
2. The checks of the pull request are green. A repository without a check never merges by itself.
3. The same value was read at the publisher two days in a row (`automerge-days`).
4. The gap with the old value is 20 % at most (`automerge-max-gap`), and a list loses at most a quarter of its lines.

Otherwise it stays a pull request to read, and its text names the first one that is missing. An issue never merges, nor does a day written alone, nor a change that already merged once and was undone. The pull request, and the merge commit unless your repository only rebases, keep the old value, the new one, the days it was read and the proof page.

```yaml
permissions:
  contents: write
  issues: write
  pull-requests: write
  checks: read
  statuses: read
steps:
  - uses: actions/checkout@v4
  - uses: changedon/changedon@v1.0.3
    with:
      pull-request: true
      automerge: true
```

With the default token, as here, GitHub holds your checks until someone approves them, so nothing merges alone. Two ways out: give `token` a token of your own, or start the checks from the same job ([how](#start-the-checks)).

Run it every day, for example with `cron: "40 9 * * *"`: when the publisher is read daily, a day without a reading starts the count again. For a source read every week, the days between two readings count. The merge is made by a later run, an hour at least after the last commit of the pull request. Your checks must fail when the page built from the value is wrong, because nobody reads the pull request before it merges. Put them on the default branch first: a pull request opened before them does not have them until its branch is updated.

[Renovate](https://docs.renovatebot.com/key-concepts/automerge/) refuses to merge without passing checks and by default hands the merge to GitHub. [Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/automating-dependabot-with-github-actions) needs a workflow that calls `gh pr merge --auto`. Both rely on the [auto-merge of GitHub](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request), which has to be allowed in the settings, asks for a paid plan on a private repository, and waits only for the checks your branch protection requires. This action merges by itself instead, once every check has ended and none is red, so it needs neither the setting nor the protection; a protection you have still applies.

### Start the checks

GitHub [holds the workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) of a pull request opened with the default token until someone approves them, and starts none after a merge made with it. Give `token` a token of your own, or start your checks from the same job with `gh workflow run <file> --ref <branch>`, which needs `actions: write` for the job and `workflow_dispatch` in the file of the checks. The branch is `changedon/<reference>/<new value>`, such as `changedon/fr-aah-maximum/1041.59`.

## What is left as it is

The job summary lists the retired models it saw and did not tell, with the reason:

- the date holds for another platform: Azure, Bedrock, OpenRouter, or the Gemini API when only Google Cloud gives a date
- the date holds for one version of the model and the code names another
- the publisher gives an earliest day ("not sooner than") and has announced no retirement
- the identifier is in a price table, a menu, a type, a comparison, a token counter, a trace, a comment or an example
- in code, the line does not say that it is a model called

Tests, documentation, lock files and files over 1 MB are not searched for names, nor, in the version after 1.0.3, folders of examples, tutorials, templates of a marketplace and evaluations; a marked value in a Markdown file is read. An open range such as `>=20` and a matrix of versions are not told. A version that covers several releases, such as `mongo:6`, is told once all of them have ended. Mistral models are not covered: no list kept here dates them.

Measured on 28 December 2026 on three public repositories the rules had not been tuned on (FastGPT, LibreChat and postiz-app): 11 facts told, 10 right, 1 wrong. The four rounds before, on other repositories, gave 7 of 16, 9 of 9, 12 of 14 and 6 of 6, and most of the causes found were corrected. No price of these three publishers has changed since ChangedOn started keeping them, on 19 December 2026: the price issue was tried on made-up rises only.

## What leaves the runner

The files are read on the runner. These requests go out, and no other:

- To `https://changedon.com/api/v1/`: the names of public lists, the references you wrote in your marks, and the version of the action. One list is read per product found, so a request for `fin-support-django` tells that some repository names Django. Never a file, a path, a line, a value you hold, a secret, or the name of the repository. As with any request, the server sees the IP address of the runner.
- To the API of GitHub, with the token of the job, to list and open the issues and the pull requests. The token goes nowhere else and is not written in the log.

The job log and the job summary hold the findings: path, line, old and new value. In a public repository they are public, as the repository is.

## When something goes wrong

- changedon.com does not answer, or refuses: a warning, and the job stays green. What was read is still told, and the summary never says that all is well. `fail-on-error: true` fails the job instead.
- An input that cannot be read, no checkout, or a permission missing to open what you asked for: the job fails and says what to change.
- Each request to changedon.com is given up after 30 seconds.

## Inputs

None is required.

| Input | Default | |
| --- | --- | --- |
| `within` | `180` | Days before the end of a fact known by its name, 0 to 730. |
| `ignore` | | Paths not to read, separated by commas or new lines: a folder, a file, or a pattern with `*` and `**`. |
| `issue` | `true` | `false` writes the job summary only: no issue, no pull request. |
| `pull-request` | `false` | `true` opens a pull request for each marked fact that changed. |
| `dry-run` | `false` | `true` shows the findings in the job summary and opens, closes or changes nothing. |
| `automerge` | `false` | `true` lets these pull requests [merge by themselves](#let-it-merge-by-itself) when four conditions hold. |
| `automerge-days` | `2` | Days in a row the same value must be read at the publisher, 1 to 30. |
| `automerge-max-gap` | `20` | Widest gap with the old value, in percent, 0 to 100. |
| `fail-on-change` | `false` | Fails the job when there is something to tell. |
| `fail-on-error` | `false` | Fails the job when changedon.com could not be read. |
| `attribution` | `true` | `false` removes the last line of the issues and pull requests, which names the action and links to it. |
| `token` | the token of the job | Opens the issues and the pull requests. |
| `source` | | Registers to follow instead of the facts of your repository, 10 at most. See [Follow a whole register](#follow-a-whole-register). |
| `days` | `1` | With `source`: how many days back to look, 1 to 30. |

An input that takes `true` or `false` refuses any other word, in the version after 1.0.3.

Outputs: `changed` (`true` or `false`) and `changes`, a JSON list with one form for every fact: `fact`, `name`, `publisher`, `old`, `new`, `from`, `before` and `next` (in the version after 1.0.3), `page`, `proof`, `gesture` (`issue` or `pull request`) and `places` (`path`, `line`).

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

The same reading runs from a command, with no GitHub in it:

```sh
npx --yes changedon check
```

`--format sarif`, `json`, `markdown` or `gitlab-codequality`, and `--fail-on-finding` to stop the build. All the options: [client/README.md](../client/README.md#check-a-repository). It needs Node.js 18.11 or later, git, and the files checked out.

- **Jenkins**, a stage of a declarative pipeline, run on Jenkins 2.580.3:

  ```groovy
  stage('Public facts') {
    steps {
      sh 'npx --yes changedon check'
    }
  }
  ```

- **GitLab**: a [CI/CD component](https://gitlab.com/changedon/public-facts) with issues and merge requests, on trial, no version released yet.

## Other tools

- AI models alone: [model-eol](https://github.com/thossullivan/model-eol) opens issues and pull requests, and [Sunset](https://github.com/AppliedBenchmark/sunset) covers more platforms, Azure, Bedrock and Mistral among them.
- Versions of packages and images: [Renovate](https://docs.renovatebot.com/) and [Dependabot](https://docs.github.com/en/code-security/dependabot) raise them.
- Values: Renovate can read changedon.com through a [custom datasource](https://docs.renovatebot.com/modules/datasource/custom/) and a [regex manager](https://docs.renovatebot.com/modules/manager/regex/) that you write, and so can [updatecli](https://www.updatecli.io/). Renovate compares versions: tried with 45.57.0 on 28 December 2026, it proposed a rate that rose, stayed silent on one that fell, and wrote `12.51` in place of `12,31`.
