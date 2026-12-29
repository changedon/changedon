# GitLab, Jenkins and the command line

The check of [the action](action.md), without GitHub.

It is one command:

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

All the inputs, permissions and versions: [the action](action.md).
