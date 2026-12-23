# llama-index-tools-changedon

[LlamaIndex](https://docs.llamaindex.ai) tools for [changedon.com](https://changedon.com): what changed in a public register, on which day, with the proof. The same tools, names, descriptions and input schemas as the MCP server at `https://changedon.com/mcp`. No key, no account.

```sh
pip install llama-index-tools-changedon
```

```python
from llama_index.tools.changedon import ChangedOnToolSpec

tools = ChangedOnToolSpec().to_tool_list()               # every tool
tools = ChangedOnToolSpec(["search_changes", "check_entity_status", "check_reference_value"]).to_tool_list()
```

With an agent:

```python
from llama_index.core.agent.workflow import FunctionAgent

agent = FunctionAgent(tools=tools, llm=llm)
await agent.run("Is Coinbase in the French crypto licence register today?")
```

Each tool calls the REST API of changedon.com and returns its JSON answer, with a `cite` address to give when reporting a fact. An error answer comes back as text for the model. `request_source` is the only tool that writes: it asks changedon.com to keep a register it does not have.

Limit: 1 000 calls per hour per IP address. Rows are served for the last 30 days; for an older day a comparison returns counts, dates and proofs, and the question about one company, one identifier or one value is answered at any date.

MIT licence. Code: [github.com/changedon/changedon](https://github.com/changedon/changedon).
