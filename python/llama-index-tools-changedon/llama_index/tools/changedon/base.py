"""LlamaIndex tools for changedon.com, built from the catalogue its MCP server lists."""
import json
from dataclasses import dataclass, field
from typing import Any, List, Literal, Optional

import changedon
from llama_index.core.tools import FunctionTool, ToolMetadata
from pydantic import Field, create_model

__version__ = "0.1.1"
USER_AGENT = f"llama-index-tools-changedon/{__version__}"
_TYPES = {"string": str, "integer": int, "number": float, "boolean": bool}


def _python_type(schema):
    if schema.get("enum"):
        return Literal[tuple(schema["enum"])]
    if schema.get("type") == "array":
        return List[_python_type(schema.get("items", {}))]
    return _TYPES.get(schema.get("type"), Any)


def _model(definition):
    schema = definition["inputSchema"]
    required = schema.get("required", [])
    fields = {}
    for name, part in schema.get("properties", {}).items():
        kind = _python_type(part)
        fields[name] = (kind, Field(..., description=part.get("description"))) if name in required else (Optional[kind], Field(None, description=part.get("description")))
    return create_model(definition["name"], **fields)


@dataclass
class _DoorMetadata(ToolMetadata):
    """Sends a model the input schema of changedon.com as it is, not a copy rebuilt from the Python types."""

    parameters: dict = field(default_factory=dict)

    def get_parameters_dict(self) -> dict:
        return {key: value for key, value in self.parameters.items() if key in ("type", "properties", "required")}

# What a model gets when it does not ask otherwise, as on changedon.com/mcp: the REST API alone would send every row and file proof.
MODEL_DEFAULTS = {"check_entity_status": {"detail": "short"}}


def _runner(client, name):
    def run(**arguments):
        try:
            return json.dumps(client.call(name, **{**MODEL_DEFAULTS.get(name, {}), **arguments}), ensure_ascii=False)
        except (changedon.ChangedOnError, ValueError) as error:
            return f"Error: {error}"

    run.__name__ = name
    return run


class ChangedOnToolSpec:
    """The tools of changedon.com: `ChangedOnToolSpec().to_tool_list()`. `names` keeps some of them."""

    def __init__(self, names=None, client=None):
        unknown = [name for name in names or [] if name not in changedon.TOOLS]
        if unknown:
            raise ValueError(f"unknown tool {', '.join(unknown)}; tools: {', '.join(changedon.TOOLS)}")
        self.client = client or changedon.Client(user_agent=USER_AGENT)
        self.spec_functions = [name for name in changedon.TOOLS if names is None or name in names]

    def to_tool_list(self):
        """One FunctionTool per tool, in the order the server lists them; each answer is the JSON of the REST API."""
        definitions = {tool["name"]: tool for tool in changedon.TOOL_DEFINITIONS}
        return [
            FunctionTool(
                fn=_runner(self.client, name),
                metadata=_DoorMetadata(
                    name=name,
                    description=definitions[name]["description"],
                    fn_schema=_model(definitions[name]),
                    parameters=definitions[name]["inputSchema"],
                ),
            )
            for name in self.spec_functions
        ]
