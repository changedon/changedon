# How to keep UK tax amounts up to date in your code

| Amount | In force on 29 December 2026 | Before |
| --- | --- | --- |
| [Personal Allowance](https://changedon.com/uk-impot-revenu-bareme/) | GBP 12,570 since 6 April 2023 or earlier | |
| [Basic rate limit](https://changedon.com/uk-impot-revenu-bareme/) | GBP 37,700 since 6 April 2023 or earlier | |
| [Additional rate threshold](https://changedon.com/uk-impot-revenu-bareme/) | GBP 125,140 since 6 April 2023 | |
| [National Insurance, employer](https://changedon.com/uk-cotisations-sociales-taux/) | 15 % since 6 April 2025 | 13.8 % |
| [National Insurance, employee](https://changedon.com/uk-cotisations-sociales-taux/) | 8 % since 6 April 2024 | 10 % |
| [VAT registration threshold](https://changedon.com/uk-tva-seuils/) | GBP 90,000 since 1 April 2024 | GBP 85,000 |
| [ISA allowance](https://changedon.com/uk-isa-plafond/) | GBP 20,000 for 2026 to 2027 | |

The tax year starts on 6 April. HMRC lists the amounts of each year on [Rates and allowances: Income Tax](https://www.gov.uk/government/publications/rates-and-allowances-income-tax/income-tax-rates-and-allowances-current-and-past).

## Have it watched

Name the amount in a comment on its line:

```python
PERSONAL_ALLOWANCE = 12_570  # changedon: gb-income-tax-personal-allowance
BASIC_RATE_LIMIT = 37_700  # changedon: gb-income-tax-basic-rate-limit
ADDITIONAL_RATE_THRESHOLD = 125_140  # changedon: gb-income-tax-additional-rate-threshold
EMPLOYER_NI_PERCENT = 15  # changedon: gb-ni-employer-rate
VAT_THRESHOLD = 90_000  # changedon: gb-vat-registration-threshold
ISA_ALLOWANCE = 20_000  # changedon: gb-isa-allowance
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

The dividend, capital gains, inheritance and corporation tax amounts:

```sh
npx -y changedon check_reference_value reference="united kingdom"
```

## Two things you still handle yourself

- **Scotland.** Income Tax bands on wages differ there. The two thresholds above are for the rest of the United Kingdom; the Personal Allowance is the same.
- **The tax year.** A return filed in January 2027 is for 2025 to 2026. Keep a table by year, and mark only the line of the current one.
