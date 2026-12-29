# How to keep German tax and wage amounts up to date in your code

| Amount | In force on 29 December 2026 | Before | Next |
| --- | --- | --- | --- |
| [Minimum wage (Mindestlohn), an hour](https://www.destatis.de/DE/Themen/Arbeit/Verdienste/Mindestloehne/_inhalt.html) | EUR 13.90 since 1 January 2026 | EUR 12.82 | EUR 14.60 on 1 January 2027 |
| [Basic allowance (Grundfreibetrag), single](https://esth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/IV-Tarif-31-34b/Paragraf-32a/inhalt.html) | EUR 12,348 since 1 January 2026 | EUR 12,096 | |
| [42 % rate, from](https://esth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/IV-Tarif-31-34b/Paragraf-32a/inhalt.html) | EUR 69,879 since 1 January 2026 | EUR 68,481 | |
| [Child benefit (Kindergeld), a month](https://esth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/X-Kindergeld-62-78/Paragraf-66/inhalt.html) | EUR 259 since 1 January 2026 | EUR 255 | |
| [Child allowance (Kinderfreibetrag), per parent](https://esth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/IV-Tarif-31-34b/Paragraf-32/inhalt.html) | EUR 3,414 since 1 January 2026 | EUR 3,336 | |
| [Trainer allowance (Übungsleiterpauschale)](https://esth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/2-Steuerfreie-Einnahmen-3-3c/Paragraf-3/inhalt.html) | EUR 3,300 since 1 January 2026 | EUR 3,000 | |
| [Solidarity surcharge exemption, single](https://esth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-27/I/inhalt.html) | EUR 20,350 since 1 January 2026 | EUR 19,950 | |

The minimum wage of 2027 comes from the [fifth adjustment order](https://www.recht.bund.de/bgbl/1/2025/268/regelungstext.pdf?__blob=publicationFile&v=3). The tax amounts are read in the [wage tax handbook of the Finance Ministry](https://esth.bundesfinanzministerium.de/lsth/2026/home.html), one edition a year.

## Have it watched

Name the amount in a comment on its line:

```python
MINDESTLOHN = 13.90  # changedon: de-minimum-wage
GRUNDFREIBETRAG = 12_348  # changedon: de-grundfreibetrag-single
KINDERGELD = 259  # changedon: de-kindergeld-per-child
KINDERFREIBETRAG = 3_414  # changedon: de-kinderfreibetrag-per-parent
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

The saver's allowance, the commuter allowance and the other amounts:

```sh
npx -y changedon check_reference_value reference="germany"
```

## Two things you still handle yourself

- **January.** From 1 January 2027, the tax amounts have no answer until the 2027 handbook is out. The action then leaves your line as it is.
- **Social contributions.** The contribution ceilings and rates are not followed yet.
