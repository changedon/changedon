# How to keep a central bank rate up to date in your code

| Rate | In force on 29 December 2026 | Before |
| --- | --- | --- |
| [ECB, deposit facility](https://changedon.com/bce-taux-directeurs-dates/) | 2.75 % since 23 December 2026 | 2.5 % |
| [ECB, main refinancing](https://changedon.com/bce-taux-directeurs-dates/) | 2.9 % since 23 December 2026 | 2.65 % |
| [Bank of England, Bank Rate](https://changedon.com/uk-banque-taux-directeur/) | 4 % since 5 November 2026 | 3.75 % |
| [Federal Reserve, upper limit](https://changedon.com/us-fed-taux-fonds-federaux/) | 4.25 % since 10 December 2026 | 4 % |

The rate of the ECB is announced some days before it applies. Code that takes the new one on the day of the announcement is early.

## Have it watched

```python
ECB_DEPOSIT_RATE = 2.75  # changedon: ecb-deposit-facility-rate
ECB_DEPOSIT_SINCE = "2026-12-23"  # changedon: ecb-deposit-facility-rate:since
BANK_RATE = 4  # changedon: gb-bank-rate
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests), every day rather than every week for a rate you show to readers: `cron: "40 9 * * *"`. A rate announced for a later day comes as a draft, ready on that day. The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

```sh
npx -y changedon check_reference_value reference=ecb-deposit-facility-rate
```

A rate written `0.0275` is left as it is, and the job summary says why: write `2.75` and divide in the code.

## Read the publisher yourself

If your program runs with a network, read the rate when it needs it: the [ECB](https://data.ecb.europa.eu/help/api/overview) and the [Federal Reserve Bank of New York](https://markets.newyorkfed.org/static/docs/markets-api.html) have a free API. A mark is for a value that has to be in the code: a page built once, a test, a default.
