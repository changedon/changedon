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

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).
