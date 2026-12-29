# Contributing

Issues are read in English and French.

## Where to change what

| Path | Edited by |
| --- | --- |
| `client/`, `server.json` | The published npm package and registry entry. `release.yml` overwrites them at each release: report a bug in an issue, a pull request here would be lost |
| `changes/`, `sources.json`, `openapi.json` | `daily.yml`, once a day |
| `client/src/check/` | What reads a repository, shared by `npx changedon check` and the action. It comes with the npm package too: report a bug in an issue |
| `python/`, `examples/`, `action/`, `docs/`, `README.md` | Pull requests welcome |

## Before a pull request

```sh
node --test scripts/*.test.mjs action/*.test.mjs
node scripts/sync-release.mjs --check
```

`node scripts/replay-docs.mjs` runs the commands of the README and of `docs/` against changedon.com.

For the Python packages, the commands are in [python.yml](.github/workflows/python.yml).

A change that someone who uses the action can see has its line in the "Unreleased" part of [CHANGELOG.md](CHANGELOG.md).

## Releasing the action

1. Publish the npm package with the same `client/src/check` first: the issues of the action send people to `npx changedon@latest check`.
2. Set the version in `action/watch.mjs` and in the workflows of the documentation, and date the "Unreleased" part of [CHANGELOG.md](CHANGELOG.md), by pull request.
3. Publish the release `v1.x.y`, marked as the latest, with the notes that `node scripts/notes.mjs 1.x.y` prints. It is immutable: a mistake is fixed in the next version.
4. Run the action from that tag in another repository.
5. Move the tag `v1` to the commit of that release. It only ever points to a published version 1.x.y, and no other tag moves. A change that breaks a workflow is a version 2, and leaves `v1` where it is.

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).
