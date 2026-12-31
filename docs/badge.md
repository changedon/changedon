# Put a badge in your README

Two badges for a repository that runs [the action](action.md). Replace `OWNER/REPO` with yours.

## The count of facts to update

For a public repository:

```md
[![public facts to update](https://img.shields.io/github/issues-search/OWNER/REPO?query=is%3Aopen%20label%3Achangedon&label=public%20facts%20to%20update)](https://github.com/OWNER/REPO/issues?q=is%3Aopen+label%3Achangedon)
```

[![public facts to update](https://img.shields.io/github/issues-search/changedon/model-retirement-alert?query=is%3Aopen%20label%3Achangedon&label=public%20facts%20to%20update)](https://github.com/changedon/model-retirement-alert/issues?q=is%3Aopen+label%3Achangedon) is the one of a [repository made for trials](https://github.com/changedon/model-retirement-alert).

[Shields.io](https://shields.io) draws it from the open issues and pull requests that carry the label `changedon`.

- It says 0 when the action has never run: put it once a first run has passed.
- Up to 1.0.6, the action puts the label on its issues only. Its pull requests are counted from the next version on.

## The fixed one

For a private repository, or to have no number:

```md
[![public facts: checked by ChangedOn](https://raw.githubusercontent.com/changedon/changedon/main/.github/assets/badge.svg)](https://github.com/changedon/changedon)
```

[![public facts: checked by ChangedOn](../.github/assets/badge.svg)](https://github.com/changedon/changedon)

It says that the action is there, not what it found.

## What a reader's browser sends

In a README on GitHub, both images are [fetched by GitHub](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls), not by the reader. Elsewhere, the browser asks Shields.io or GitHub for the image. Neither set a cookie with it on 29 December 2026. No badge is served by changedon.com.
