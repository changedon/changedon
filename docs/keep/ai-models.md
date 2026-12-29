# How to keep AI model names up to date in your code

A model name is a constant with an end date. The call fails once the publisher has retired the model.

| Model | Ends on | Named by the publisher to replace it |
| --- | --- | --- |
| [`gpt-4o`](https://changedon.com/ia-retraits-modeles-openai/) | 14 January 2027 | `gpt-6-luna` |
| [`gpt-4o-mini`](https://changedon.com/ia-retraits-modeles-openai/) | 14 January 2027 | `gpt-6-luna` |
| [`claude-opus-4-5-20251101`](https://changedon.com/ia-retraits-modeles-claude/) | 22 January 2027 | `claude-opus-5-6` or `claude-opus-5-5` |

Read on 29 December 2026. The dates move: the lists above keep each version.

## Have them watched

No mark is needed: the action knows the names of OpenAI and Claude models, and those of Gemini in a file that shows which Google service it calls. Add [the workflow with issues alone](../action.md#the-workflow). 180 days before the end, one issue gives the files, the lines, the day and the replacement when the publisher names one. It writes nothing in your code, because a new model has to be tried first.

The next ends, soonest first:

```sh
npx -y changedon list_scheduled_changes topic=ai-models
```

## What it leaves out

- A model called through Azure, Bedrock or OpenRouter: the dates are not the same there. [Sunset](https://github.com/AppliedBenchmark/sunset) covers Azure and Bedrock.
- Mistral models.
- A name in a price table, a test or an example. The job summary lists what was left, [with the reason](../action.md#what-is-left-as-it-is).

## Read the publisher yourself

[OpenAI](https://platform.openai.com/docs/deprecations), [Claude](https://platform.claude.com/docs/en/about-claude/model-deprecations) and [Gemini](https://ai.google.dev/gemini-api/docs/deprecations) each have a page of dates. Keeping the name in one place of your configuration makes the change one line.
