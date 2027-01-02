# Mark a value

A number does not say what it is. A comment names it, and [the action](action.md) then tells you, or corrects it, when its publisher changes it.

1. Find its reference: `npx -y changedon check_reference_value reference="minimum wage"` answers with the ones that fit.
2. Write `changedon: <reference>` in a comment next to the number.
3. Run the workflow: the job summary shows what it read.

Ready pages for the values most often written in code: [keep a value up to date](keep/README.md).

## Where the mark goes

The mark goes in a comment, on the line of the value or alone on the line before:

| File | Mark |
| --- | --- |
| JavaScript, TypeScript | `// changedon: ecb-deposit-facility-rate` or `/* ... */` |
| Python, YAML | `# changedon: gb-minimum-wage` |
| HTML, Markdown | `<!-- changedon: fr-aah-maximum -->` |
| A number inside a sentence, in HTML, Markdown, Svelte, Astro or Vue | `<span data-changedon="fr-micro-bnc-ceiling">83 600</span>`, in [the version after 1.0.6](#in-the-version-after-106) |
| JSON | a file `rates.changedon.json` next to `rates.json`: `{ "/ecb/deposit": "ecb-deposit-facility-rate" }`, each key a [JSON pointer](https://www.rfc-editor.org/rfc/rfc6901) |

| Reference | What is written |
| --- | --- |
| `gb-minimum-wage` | the value in force |
| `gb-minimum-wage:since` | the day it runs from |
| `eu-jo-entrees-en-vigueur/32026R2694` | the day a published EU act enters into force, by its CELEX number: a row of [list_scheduled_changes](https://changedon.com/api/v1/list_scheduled_changes?source=eu-jo-entrees-en-vigueur), as `source/id` |

A value announced for a later day comes as a draft pull request that names the day. The draft is ready for review from that day on. When the publisher moves the day, the pull request follows, unless you added a commit to it: you can work on its branch.

The number keeps its form: `1 033,32 €` becomes `1 041,59 €`, and `1_033.32` becomes `1_041.59`. Nothing is written, and the job summary says why, when:

- the reference is unknown, or its value could not be read at the publisher
- the date comes from a list that repeats what publishers say, such as endoflife.date
- the line holds several numbers or several dates, unless the mark is [on the element](#in-the-version-after-106) of one of them
- the value is rounded, in another unit, or more than twice or less than half the one in force (cents, a rate written 0.025)
- the number is not the whole value: an argument, a factor, an index, a version, part of an address
- the line names another currency or a scale, such as thousands
- the new value has decimals, and the file holds a whole number that does not show how it writes them: `12` to 12.31
- the mark is in a workflow file, which the token of a workflow cannot change

To have pull requests opened, use [the workflow with pull requests](action.md#the-workflow-with-pull-requests): it gives the job the permissions and sets `pull-request: true`. Without the permissions, the job summary shows each correction.

The run must be on the last commit of the default branch.

GitHub holds your workflows on a pull request opened with the default token until someone approves them. To have your checks run on it, give `token` a token of your own.

It never writes on your default branch by itself: only a pull request does, yours to merge unless you turn on [automerge](automatic-merge.md). It touches nothing without a mark. A pull request or an issue you close is not opened again for the same change.

Template repository, with a pull request and a draft it opened: [marked-value-update](https://github.com/changedon/marked-value-update).

## In the version after 1.0.6

Not in the published version yet.

- Two values or more that one publisher changes on the same day come in one pull request, `changedon/group/<publisher>/<day>`, with a box per value. Uncheck a box to keep your value: the next run takes it out and does not propose it again. Closing the pull request does so for every value it holds, not for one that changes later. A value read a day after the others joins it. Once you add a commit, the action no longer writes on that branch, and a new value has its own pull request.
- A number inside a sentence is marked on its element, in an HTML, Markdown, Svelte, Astro or Vue file as in [a page online](action.md#read-a-page-online):

  ```html
  <p>From 15 000 to <span data-changedon="fr-micro-bnc-ceiling">83 600</span> euros of yearly receipts.</p>
  ```

  The mark goes around one number, whole: `<b>3</b>,75` is refused. The rest of the line may hold others. A text that comes from the code, such as `{RATE}`, is marked where the code writes it. Version 1.0.6 does not see these marks: it says nothing of them.
- A pull request that conflicts with the default branch, or that lacks a mark added since, is written again, unless you added a commit to it.
- A pull request also gives the value before and the next one when the publisher has dated it: `12.71` since 2026-04-01; before: `12.21`; next: `13.21` from 2027-04-01. It takes the label `changedon`, as the issues do: `is:open label:changedon user:<you>` in the search of GitHub lists all that is open in your repositories. For reviewers, GitHub reads your [CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) file. With the default token, GitHub signs the commits.
- Right before it writes, the action asks for the value again, and writes one only when `state` in the answer is `confirmed` (two official sources) or `single_source` (one official source, read twice). A value still waiting for its second read is told in the job summary, not written.

All the inputs, permissions and versions: [the action](action.md).
