"""LangChain tools for changedon.com, built from the catalogue its MCP server lists."""
import json

import changedon
from langchain_core.tools import StructuredTool, ToolException

__version__ = "0.1.1"
USER_AGENT = f"langchain-changedon/{__version__}"

# What a model gets when it does not ask otherwise, as on changedon.com/mcp: the REST API alone would send every row and file proof.
MODEL_DEFAULTS = {"check_entity_status": {"detail": "short"}}


def _runner(client, name):
    def run(**arguments):
        try:
            return json.dumps(client.call(name, **{**MODEL_DEFAULTS.get(name, {}), **arguments}), ensure_ascii=False)
        except (changedon.ChangedOnError, ValueError) as error:
            raise ToolException(str(error)) from error

    return run


def get_tools(names=None, client=None):
    """The tools of changedon.com as LangChain tools, in the order the server lists them.

    `names` keeps some of them. Each answer is the JSON the REST API returns, with its `cite` address.
    """
    client = client or changedon.Client(user_agent=USER_AGENT)
    unknown = [name for name in names or [] if name not in changedon.TOOLS]
    if unknown:
        raise ValueError(f"unknown tool {', '.join(unknown)}; tools: {', '.join(changedon.TOOLS)}")
    return [
        StructuredTool(
            name=tool["name"],
            description=tool["description"],
            args_schema=tool["inputSchema"],
            func=_runner(client, tool["name"]),
            handle_tool_error=True,
        )
        for tool in changedon.TOOL_DEFINITIONS
        if names is None or tool["name"] in names
    ]


__all__ = ["get_tools", "USER_AGENT"]
