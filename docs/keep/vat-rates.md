# How to keep VAT rates up to date in your code

| Standard rate | In force on 29 December 2026 | Before |
| --- | --- | --- |
| [Romania](https://changedon.com/ue-tedb-taux-tva/) | 21 % since 1 August 2025 | 19 % |
| [Estonia](https://changedon.com/ue-tedb-taux-tva/) | 24 % since 1 July 2025 | 22 % |

A country changes its rate on the day it chooses, once in several years: a table copied into a shop goes wrong with no error.

## Have the whole table watched

One country and one rate per line, between two comments:

```yaml
# changedon: eu-standard-vat-rates
AT: 20
EE: 24
RO: 21
# changedon: end
```

The action corrects a rate that changed. It adds no country to your table and takes none out.

## Have one rate watched

```python
VAT_RO = 21  # changedon: ro-vat-standard-rate
```

Each country of the EU has its reference, with its two-letter code first. The United Kingdom is `gb-standard-vat-rate`.

```sh
npx -y changedon check_reference_value reference=ro-vat-standard-rate
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General. A rate written `0.21` or `1.21` is left as it is, and the job summary says why: write `21` and divide in the code.

## What the action does not know

- Which rate applies to a product. Reduced rates and their lists of products are not compared.
- The rate to put on an old invoice: that is the one of the day of the sale. Keep a dated table if you need it.

## Read the publisher yourself

The European Commission keeps the rates in [Taxes in Europe](https://ec.europa.eu/taxation_customs/tedb/). A payment provider that computes the tax spares you the table.
