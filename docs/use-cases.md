# Use cases

No recipe needs a key or an account. The notebook one starts with `pip install changedon`, the agent one with `pip install langchain-changedon langchain`; there, `model` is the chat model you already use.

Each one also has a template repository, to copy with **Use this template**.

## A model you call is about to be retired

The retirement dates of OpenAI, Claude and Gemini models, soonest first:

```sh
npx -y changedon list_scheduled_changes topic=ai-models
```

OpenAI, Claude and Gemini API prices, with their changes over 30 days: https://changedon.com/ai-api-prices/

GPT-4o leaves the OpenAI API on 14 January 2027 and Claude Opus 4.5 leaves the Claude API on 22 January 2027 (read on 28 December 2026).

To have an issue in your repository 180 days before a model it calls is retired: [the workflow of the action](action.md#the-workflow).

Template: [model-retirement-alert](https://github.com/changedon/model-retirement-alert), the same workflow in a repository to copy.

## A vulnerability enters the CISA list of exploited ones

The [action](action.md#follow-a-whole-register) with `source: us-cisa-vulnerabilites-exploitees`. To ask about one CVE:

```sh
npx -y changedon check_value_presence source=us-cisa-vulnerabilites-exploitees value=CVE-2021-44228
```

What changed in the CISA list of exploited vulnerabilities between two days:

```sh
npx -y changedon compare_source_days source=us-cisa-vulnerabilites-exploitees from=2026-12-18 to=2026-12-19
```

Template: [exploited-cve-alert](https://github.com/changedon/exploited-cve-alert), an issue when the catalog changes.

## Your runtime reaches its end of support

86 products, among them Node.js, Python, the AWS Lambda runtimes and the Linux distributions:

```sh
npx -y changedon list_scheduled_changes source=fin-support-nodejs
npx -y changedon list_scheduled_changes topic=software-end-of-life query=python
```

Template: [runtime-end-of-life-alert](https://github.com/changedon/runtime-end-of-life-alert), an issue 180 days before the version in `.nvmrc` or `.python-version` reaches its end of life.

## An official value is written in your code

A minimum wage, a policy rate or an index copied into a constant goes stale without a sign. [Mark it](action.md#mark-a-fact), and the action shows the correction in the job summary, or in a pull request once you turn them on. To fail the build instead, this step fails the build the day the value in force is no longer yours (here the French gross hourly minimum wage):

```yaml
- name: The minimum wage in the code is still the one in force
  run: |
    curl -s "https://changedon.com/api/v1/check_reference_value?reference=fr-smic-hourly-gross&value=12.51" \
      | jq -e '.result.believed.matches'
```

Template: [stale-constant-check](https://github.com/changedon/stale-constant-check), a build that fails when a value of `official-values.json` is no longer in force.

## A firm says it is licensed

Every licence register and warning list of a sector, in one call: listed, ended, warned about, possible match, removed or absent, per register.

```sh
curl "https://changedon.com/api/v1/check_entity_status?value=Coinbase&topic=crypto-licences"
```

Topics: `crypto-licences`, `banks`, `financial-firms`, `investment-funds`, `insurers`, `trust-services`.

Template: [licensed-firm-check](https://github.com/changedon/licensed-firm-check), a daily run that fails when a firm of `firms.json` leaves its register.

## An open data set changes its columns

The columns a data set has today:

```sh
curl -s "https://changedon.com/api/v1/get_source?source=amf-psan" | jq .result.columns
```

Template: [dataset-columns-check](https://github.com/changedon/dataset-columns-check), an issue that names the columns added and removed.

## An agent answers with a value it learned months ago

Give it the tools: the [MCP server](mcp.md), or in Python

```python
from langchain_changedon import get_tools
from langchain.agents import create_agent

agent = create_agent(model, get_tools(["check_reference_value", "list_scheduled_changes", "check_entity_status"]))
agent.invoke({"messages": [("user", "Is GPT-4o still served by the OpenAI API next month?")]})
```

Template: [agent-with-current-facts](https://github.com/changedon/agent-with-current-facts), a LangChain agent that runs with a local model.

## A register changed and you want the rows

In a notebook, one line per row added, modified or removed:

```python
import changedon
changedon.changes("amf-psan", "2026-12-08", "2026-12-22")
```

Template: [register-changes-notebook](https://github.com/changedon/register-changes-notebook), a Jupyter notebook to run or open in Colab.
