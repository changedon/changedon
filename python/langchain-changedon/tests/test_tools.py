"""python3 -m unittest discover -s tests   (no network; needs langchain-core and changedon)"""
import json
import unittest

import changedon
from langchain_core.utils.function_calling import convert_to_openai_tool

from langchain_changedon import USER_AGENT, get_tools


class Wire:
    def __init__(self, status=200, body=None):
        self.status, self.body, self.seen, self.agents = status, body or {"result": {"ok": True}}, [], []

    def __call__(self, url, headers):
        self.seen.append(url)
        self.agents.append(headers["User-Agent"])
        return self.status, {}, json.dumps(self.body).encode()


def tools_on(wire, names=None, **options):
    return get_tools(names, client=changedon.Client(send=wire, pause=0, **options))


class Tools(unittest.TestCase):
    def test_every_tool_of_the_catalogue_is_there_with_its_schema(self):
        tools = tools_on(Wire())
        self.assertEqual([tool.name for tool in tools], changedon.TOOLS)
        for tool, definition in zip(tools, changedon.TOOL_DEFINITIONS):
            self.assertEqual(tool.description, definition["description"])
            sent = convert_to_openai_tool(tool)["function"]
            self.assertEqual(sent["name"], definition["name"])
            self.assertEqual(sent["parameters"]["properties"], definition["inputSchema"]["properties"])
            self.assertEqual(sent["parameters"].get("required", []), definition["inputSchema"].get("required", []))

    def test_a_tool_call_runs_on_the_rest_api_and_returns_its_json(self):
        wire = Wire(body={"result": {"added": 2}, "read_on": "2026-12-22"})
        (compare,) = tools_on(wire, ["compare_source_days"])
        answer = compare.invoke({"source": "amf-psan", "from": "2026-12-01", "to": "2026-12-09"})
        self.assertEqual(json.loads(answer)["result"], {"added": 2})
        self.assertEqual(wire.seen, ["https://changedon.com/api/v1/compare_source_days?source=amf-psan&from=2026-12-01&to=2026-12-09"])

    def test_a_status_comes_short_unless_the_model_asks_for_the_rows(self):
        wire = Wire()
        (status,) = tools_on(wire, ["check_entity_status"])
        status.invoke({"value": "Coinbase", "topic": "banks"})
        status.invoke({"value": "Coinbase", "topic": "banks", "detail": "full"})
        self.assertEqual([url.split("detail=")[1].split("&")[0] for url in wire.seen], ["short", "full"])

    def test_a_tool_call_of_a_model_gets_its_tool_message(self):
        (reference,) = tools_on(Wire(body={"result": {"value": "2.5"}}), ["check_reference_value"])
        message = reference.invoke({"type": "tool_call", "id": "call_1", "name": "check_reference_value", "args": {"reference": "ecb-deposit-facility-rate"}})
        self.assertEqual((message.tool_call_id, message.name, json.loads(message.content)["result"]), ("call_1", "check_reference_value", {"value": "2.5"}))

    def test_the_default_client_names_this_package(self):
        self.assertEqual(USER_AGENT, "langchain-changedon/0.1.1")
        tool = get_tools(["get_source"])[0]
        self.assertEqual(tool.func.__closure__[0].cell_contents.user_agent, USER_AGENT)

    def test_an_error_answer_comes_back_as_text_for_the_model(self):
        (source,) = tools_on(Wire(404, {"error": "unknown source nope"}), ["get_source"])
        self.assertEqual(source.invoke({"source": "nope"}), "unknown source nope")
        wire = Wire()
        (source,) = tools_on(wire, ["get_source"])
        self.assertEqual(source.invoke({}), "get_source needs source; nothing was sent")
        self.assertEqual(wire.seen, [])

    def test_an_unknown_name_is_refused(self):
        with self.assertRaisesRegex(ValueError, "unknown tool nope"):
            get_tools(["nope"])


if __name__ == "__main__":
    unittest.main()
