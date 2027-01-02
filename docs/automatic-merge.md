# Let a correction merge by itself

For the pull requests of [marked values](mark-a-value.md) and [lists](mark-a-list.md).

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
  - uses: changedon/changedon@v1.0.6
    with:
      pull-request: true
      automerge: true
```

With the default token, as here, GitHub holds your checks until someone approves them, so nothing merges alone. Two ways out: give `token` a token of your own, or start the checks from the same job ([how](#start-the-checks)).

Run it every day, for example with `cron: "40 9 * * *"`: when the publisher is read daily, a day without a reading starts the count again. For a source read every week, the days between two readings count. The merge is made by a later run, an hour at least after the last commit of the pull request. Your checks must fail when the page built from the value is wrong, because nobody reads the pull request before it merges. Put them on the default branch first: a pull request opened before them does not have them until its branch is updated.

[Renovate](https://docs.renovatebot.com/key-concepts/automerge/) refuses to merge without passing checks and by default hands the merge to GitHub. [Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/automating-dependabot-with-github-actions) needs a workflow that calls `gh pr merge --auto`. Both rely on the [auto-merge of GitHub](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request), which has to be allowed in the settings, asks for a paid plan on a private repository, and waits only for the checks your branch protection requires. This action merges by itself instead, once every check has ended and none is red, so it needs neither the setting nor the protection; a protection you have still applies.

## Several values in one pull request

In the version after 1.0.6, two values or more that one publisher changes on the same day [share a pull request](mark-a-value.md#in-the-version-after-106). The conditions are judged value by value. One that someone has to read, for its gap or its source, has its own pull request, which says why. The ones that are ready merge together, and the merge commit names each. A value that has been read for fewer days than the others leaves for its own pull request instead of holding them back.

## Start the checks

GitHub [holds the workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) of a pull request opened with the default token until someone approves them, and starts none after a merge made with it. Give `token` a token of your own, or start your checks from the same job with `gh workflow run <file> --ref <branch>`, which needs `actions: write` for the job and `workflow_dispatch` in the file of the checks. The branch is `changedon/<reference>/<new value>`, such as `changedon/fr-aah-maximum/1041.59`, or `changedon/group/<publisher>/<day>` for several values.

All the inputs, permissions and versions: [the action](action.md).
