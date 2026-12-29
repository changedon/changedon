# How to keep Italian tax amounts up to date in your code

| Amount | In force on 29 December 2026 | Before | Next |
| --- | --- | --- | --- |
| [Legal interest rate](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1942-03-16;262:2~art1284) | 1.6 % since 1 January 2026 | 2 % | 3.4 % on 1 January 2027 |
| [IRPEF, first bracket up to](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2026-06-19;117:1~art11) | EUR 28,000 since 1 January 2024 | EUR 15,000 | |
| [IRPEF, second bracket rate](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2026-06-19;117:1~art11) | 33 % since 1 January 2026 | 35 % | |
| [IRPEF, 43 % rate above](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2026-06-19;117:1~art11) | EUR 50,000 since 1 January 2022 | EUR 75,000 | |
| [Regime forfettario, turnover limit](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2026-06-19;117:1~art232) | EUR 85,000 since 1 January 2023 | EUR 65,000 | |
| [Cash payments, banned from](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2007-11-21;231~art49) | EUR 5,000 since 1 January 2023 | EUR 2,000 | |

Each amount is read in the text of the law, on [Normattiva](https://www.normattiva.it/).

## Have it watched

Name the amount in a comment on its line:

```python
LEGAL_INTEREST_PERCENT = 1.6  # changedon: it-legal-interest-rate
IRPEF_FIRST_LIMIT = 28_000  # changedon: it-irpef-first-limit
IRPEF_MIDDLE_PERCENT = 33  # changedon: it-irpef-middle-rate
FORFETTARIO_LIMIT = 85_000  # changedon: it-regime-forfettario-turnover-limit
CASH_LIMIT = 5_000  # changedon: it-cash-limit
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

The tax credits and the other rates:

```sh
npx -y changedon check_reference_value reference="italy"
```

## Two things you still handle yourself

- **Regional and municipal surcharges.** They come on top of IRPEF and differ from place to place.
- **The tax year.** A return filed in 2027 is for 2026. Keep a table by year, and mark only the line of the current one.
