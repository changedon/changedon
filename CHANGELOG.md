# Changelog

The versions of the [GitHub action](docs/action.md), newest first. The npm and Python packages have their own numbers.

## Unreleased

### Added

- The check tells when a GitHub runner image, the Node.js of an action, a Kubernetes version of EKS or AKS, a runtime of Google Cloud functions, App Engine or Azure Functions, or a version of the GitHub REST API or the Google Ads API ends.
- `currencies`, a list to mark: the codes no longer in use are taken out.
- An issue says how to fix it, step by step: the replacement, each file and line, the command that checks the result. A pull request gives the command that checks its value.
- `agent-rules: true` opens one pull request that adds to `AGENTS.md` or `CLAUDE.md` how a coding agent checks an official value. Off by default.
- Each issue and pull request ends with a line that names the action. `attribution: false` removes it.
- A pull request tells the value before, and the next one when the publisher has dated it. The `changes` output has them too, as `before` and `next`.
- Pull requests take the label `changedon`.
- `url` reads pages online: a value marked in the page, `data-changedon="fr-smic-hourly-gross"` on its element, that is no longer the one in force, or is announced to change, opens an issue. Never a pull request.
- A number inside a sentence is marked on its element, `<span data-changedon="fr-micro-bnc-ceiling">83 600</span>`, in an HTML, Markdown, Svelte, Astro or Vue file as in a page online. The mark goes around one number, whole. A text that comes from the code, such as `{RATE}`, is marked where the code writes it.
- A marked value whose publisher dated its next review (a decision, a release, a yearly review) and has not published the value yet opens one dated issue in the 30 days before that day. The issue names the review. Nothing is changed, and no pull request opens for it.
- Each pull request has a link to report a wrong value. It opens a new issue in this repository, which names the public reference and the value, never your repository.

### Changed

- A marked value that changed opens its pull request without `pull-request: true` when the job has `contents: write` and `pull-requests: write`. Without them, the job summary shows the correction, as before. `pull-request: false` opens none. `automerge` stays off by default.
- Two values or more that one publisher changes on the same day come in one pull request, with a box per value: unchecked, a value is taken out and not proposed again. A value alone keeps its own pull request, and so does one already open.
- A value is asked for again right before it is written, and written only when it is confirmed by two official sources or was read twice at one.
- A pull request that conflicts, or lacks a mark added since, is written again, unless someone added a commit to it.
- The issue of an end is closed once the files no longer hold the name.
- An input that is neither `true` nor `false` is refused. `dry-run: yes` was read as false.

### Fixed

- A list that changedon.com cannot give today no longer stops the rest: the job summary names it, and the other facts are told.
- A model named in an `examples` folder, or inside a comment of several lines, is no longer told.
- A table of models, constants that only name them, an entry with a price or a size, and a catalogue with one file per model are no longer told as calls.
- A Gemini model gets the date of the platform named beside it, not of one named elsewhere in the file. Google AI Studio is the Gemini API.

## 1.0.6 - 2026-12-31

### Fixed

- An OpenAI or Claude model that ends on a day to come is told again. ChangedOn renamed its lists on 29 December 2026 and gives the new names to the action from 1.0.5 on, and 1.0.5 did not read them.

## 1.0.5 - 2026-12-31

### Fixed

- A repository of several hundred megabytes no longer stops the action for lack of memory. Files are read one at a time.
- The log and the job summary tell how many files are not read, and why: over 1 MB, binary, or JSON data in a folder of more than 500 JSON files. A file of data that holds a `changedon:` mark is read.

## 1.0.4 - 2026-12-29

### Fixed

- An OpenAI or Claude model that ends on a day to come is told again. Since 28 December 2026, ChangedOn gives these days as read at the publisher, under another list than the one the action read, and versions up to 1.0.3 say "Nothing to tell".

## 1.0.3 - 2026-12-29

### Added

- `pull-request: true` opens a pull request that corrects a marked value or list. Off by default: the job summary shows the correction.
- `automerge: true` merges that pull request when four conditions hold. Off by default.
- `dry-run: true` shows the findings and changes nothing. `fail-on-error: true` fails the job when changedon.com could not be read.

### Changed

- The action is now called ChangedOn public facts.
- Models and versions are still told when a list the action does not use cannot be read.
- The `changes` output has new fields since 1.0.1: `fact`, `name`, `publisher`, `old`, `new`, `from`, `page`, `proof`, `gesture` and `places`.

Earlier versions: [the releases](https://github.com/changedon/changedon/releases).
