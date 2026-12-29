# How to keep Brazilian tax and wage amounts up to date in your code

| Amount | In force on 29 December 2026 | Before |
| --- | --- | --- |
| [Minimum wage, a month](https://changedon.com/br-camara-decreto-salario-minimo/) | BRL 1,621 since 1 January 2026 | BRL 1,518 |
| [INSS contribution ceiling](https://changedon.com/br-inss-tabela-contribuicao/) | BRL 8,475.55 since 1 January 2026 | BRL 8,157.41 |
| [IRPF, monthly base taxed at zero, up to](https://changedon.com/br-receita-irpf-tabela-2026/) | BRL 2,428.80 since 1 January 2026 or earlier | |
| [IRPF, monthly income with no tax due, up to](https://changedon.com/br-receita-irpf-tabela-2026/) | BRL 5,000 since 1 January 2026 | |
| [FGTS, employer rate](https://changedon.com/br-camara-lei-fgts/) | 8 % since 14 May 1990 | |
| [Simples Nacional, revenue limit](https://changedon.com/br-camara-lei-complementar-123/) | BRL 4,800,000 since 1 January 2018 | |

The amounts are read in the texts of law kept by the Chamber of Deputies, at the INSS and at the Receita Federal.

## Have it watched

Name the amount in a comment on its line:

```python
SALARIO_MINIMO = 1_621  # changedon: br-minimum-wage-monthly
INSS_TETO = 8_475.55  # changedon: br-inss-ceiling
IRPF_ISENTO = 2_428.80  # changedon: br-irpf-monthly-zero-limit
SIMPLES_LIMITE = 4_800_000  # changedon: br-simples-nacional-limit
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General.

The INSS brackets and the IRPF deductions:

```sh
npx -y changedon check_reference_value reference="brazil"
```

## Two things you still handle yourself

- **The minimum wage of 2027.** Its decree is not followed yet. From 1 January 2027 the reference has no answer until it is, and the action leaves your line as it is.
- **The MEI limit.** Its rise in 2027 depends on the budget law. It is not in the list.
