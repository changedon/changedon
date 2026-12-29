# Follow a whole register

For a list your code does not hold: the firms licensed by a regulator, the exploited vulnerabilities of CISA, the recalls of a product.

With `source`, [the action](action.md) follows registers instead of your repository, and opens an issue when one changes. Run it every day, or give `days` the interval of your schedule:

```yaml
# .github/workflows/register.yml
on:
  schedule:
    - cron: "40 9 * * *"
  workflow_dispatch:
permissions:
  issues: write
concurrency: register
jobs:
  register:
    runs-on: ubuntu-latest
    steps:
      - uses: changedon/changedon@v1.0.3
        with:
          source: amf-psan
```

The identifier is the last part of the address of the page of a register: `amf-psan` for https://changedon.com/amf-psan/. All of them: [the lists kept](https://changedon.com/sources/). Ten at most in one step, with `source: amf-psan, us-cisa-vulnerabilites-exploitees`.

No checkout is needed. With `source`, the marks and names of your repository are not read: put the two in two steps.

All the inputs, permissions and versions: [the action](action.md).
