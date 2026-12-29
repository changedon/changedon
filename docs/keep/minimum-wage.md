# How to keep a minimum wage up to date in your code

| Rate, an hour | In force on 29 December 2026 | Before | Next |
| --- | --- | --- | --- |
| [United Kingdom, 21 and over](https://changedon.com/uk-salaire-minimum/) | GBP 12.71 since 1 April 2026 | GBP 12.21 | GBP 13.21 on 1 April 2027 |
| [United Kingdom, 18 to 20](https://changedon.com/uk-salaire-minimum/) | GBP 10.85 since 1 April 2026 | GBP 10 | GBP 11.27 on 1 April 2027 |
| [France, gross](https://changedon.com/fr-insee-smic-horaire-brut/) | EUR 12.51 since 1 December 2026 | EUR 12.31 | |
| [Ontario](https://changedon.com/ca-edsc-salaires-minimums/) | CAD 17.95 since 1 October 2026 | CAD 17.60 | |
| [United States, federal](https://changedon.com/us-dol-salaire-minimum/) | USD 7.25 since 24 July 2009 | USD 6.55 | |

A yearly reminder is enough for the United Kingdom, where the rates change [on 1 April every year](https://www.gov.uk/national-minimum-wage-rates). It is not for France: the rate rises [each 1 January](https://www.service-public.gouv.fr/particuliers/vosdroits/F2300), and also during the year, as on 1 December 2026.

## Have it watched

Name the rate in a comment on its line:

```js
const MIN_WAGE_GB = 12.71; // changedon: gb-minimum-wage
const MIN_WAGE_GB_18_TO_20 = 10.85; // changedon: gb-minimum-wage-18-to-20
const SMIC_HOURLY = 12.51; // changedon: fr-smic-hourly-gross
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General. When the rate changes, a pull request writes the new one. When the next rate is already published, as in the United Kingdom, the pull request is a draft until the day.

The other references, by country:

```sh
npx -y changedon check_reference_value reference="minimum wage"
```

## Two things you still handle yourself

- **The day a rate starts.** Payroll for March still needs the rate of March after 1 April. If your code computes past periods, keep a dated table, and mark only its last line.
- **A rounded or monthly amount.** The action does not turn an hourly rate into a monthly one. Compute it from the hourly rate, or mark it with its own reference, such as `fr-smic-monthly-net`.
