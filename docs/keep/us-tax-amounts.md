# How to keep US tax amounts up to date in your code

| Amount | In force on 29 December 2026 | Before | Next |
| --- | --- | --- | --- |
| [Standard deduction, single](https://changedon.com/us-irs-ajustements-annuels/) | USD 16,100 since 1 January 2026 | USD 15,750 | USD 16,600 on 1 January 2027 |
| [Standard deduction, married filing jointly](https://changedon.com/us-irs-ajustements-annuels/) | USD 32,200 since 1 January 2026 | USD 31,500 | USD 33,200 on 1 January 2027 |
| [Social Security wage base](https://changedon.com/us-irs-plafonds-retraite/) | USD 184,500 since 1 January 2026 | USD 176,100 | USD 192,300 on 1 January 2027 |
| [Gift tax annual exclusion](https://changedon.com/us-irs-donations-successions/) | USD 19,000 since 1 January 2025 | USD 18,000 | USD 20,000 on 1 January 2027 |
| [Mileage rate, business](https://changedon.com/us-irs-bareme-kilometrique/) | 76 cents a mile since 1 July 2026 | 72.5 cents | |
| [401(k) contribution](https://changedon.com/us-irs-plafonds-retraite/) | USD 24,500 since 1 January 2026 | USD 23,500 | USD 25,500 on 1 January 2027 |
| [IRA contribution](https://changedon.com/us-irs-plafonds-retraite/) | USD 7,500 since 1 January 2026 | USD 7,000 | |
| [HSA contribution, self-only](https://www.irs.gov/publications/p969) | USD 4,400 since 1 January 2026 | USD 4,300 | USD 4,500 on 1 January 2027 |
| [HSA contribution, family](https://www.irs.gov/publications/p969) | USD 8,750 since 1 January 2026 | USD 8,550 | USD 9,000 on 1 January 2027 |
| [Medicare Part B premium, a month](https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles) | USD 202.90 since 1 January 2026 | USD 185 | USD 209.40 on 1 January 2027 |
| [Poverty guideline, one person](https://www.federalregister.gov/documents/full_text/html/2026/01/15/2026-00755.html) | USD 15,960 since 13 January 2026 | USD 15,650 | |

The IRS published most amounts of 2027 [on 5 November 2026](https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2027-taxpayers-continue-to-benefit-from-the-working-families-tax-cuts). The Social Security Administration published its wage base [on 26 October 2026](https://www.federalregister.gov/documents/2026/10/26/2026-21796/cost-of-living-increase-and-other-determinations-for-2027). The limits of 2027 come from [Notice 2026-66](https://www.irs.gov/pub/irs-drop/n-26-66.pdf) for retirement plans and [Rev. Proc. 2026-24](https://www.irs.gov/pub/irs-drop/rp-26-24.pdf) for the HSA. The mileage rate also changed during the year, on 1 July 2026.

## Have it watched

Name the amount in a comment on its line:

```python
STANDARD_DEDUCTION_SINGLE = 16_100  # changedon: us-standard-deduction-single
STANDARD_DEDUCTION_JOINT = 32_200  # changedon: us-standard-deduction-married-joint
SS_WAGE_BASE = 184_500  # changedon: us-social-security-wage-base
GIFT_EXCLUSION = 19_000  # changedon: us-gift-tax-annual-exclusion
MILEAGE_CENTS = 76  # changedon: us-standard-mileage-rate-business
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

A name holds the country, the amount and the case, never the year: `us-standard-deduction-single` stays the same in 2027.

The brackets, the catch-up limits, the EITC, the AMT exemption, SSI and the payroll tax rates:

```sh
npx -y changedon check_reference_value reference="united states"
```

## Two things you still handle yourself

- **The tax year.** A return filed in 2027 is for 2026. If your code computes a past year, keep a table by year, and mark only the line of the current one.
- **A rate written as a fraction.** The action leaves `0.062` as it is, because the reference holds 6.2 percent. Write `6.2` and divide in the code to have it corrected.
