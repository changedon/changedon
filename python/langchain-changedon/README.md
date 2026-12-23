# langchain-changedon

[LangChain](https://python.langchain.com) tools for [changedon.com](https://changedon.com): what changed in a public register, on which day, with the proof. The same tools, names, descriptions and input schemas as the MCP server at `https://changedon.com/mcp`. No key, no account.

```sh
pip install langchain-changedon
```

```python
from langchain_changedon import get_tools

tools = get_tools()                                      # every tool
tools = get_tools(["search_changes", "check_entity_status", "check_reference_value"])

model_with_tools = model.bind_tools(tools)               # any chat model that calls tools
```

With an agent:

```python
from langgraph.prebuilt import create_react_agent

agent = create_react_agent(model, get_tools())
agent.invoke({"messages": [("user", "Is Coinbase in the French crypto licence register today?")]})
```

Each tool calls the REST API of changedon.com and returns its JSON answer, with a `cite` address to give when reporting a fact. An error answer comes back as text for the model. `request_source` is the only tool that writes: it asks changedon.com to keep a register it does not have.

Limit: 1 000 calls per hour per IP address. Rows are served for the last 30 days; for an older day a comparison returns counts, dates and proofs, and the question about one company, one identifier or one value is answered at any date.

MIT licence. Code: [github.com/changedon/changedon](https://github.com/changedon/changedon).
