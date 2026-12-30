"""python3 -m unittest discover -s tests   (no network; needs llama-index-core and changedon)"""
import json
import unittest

import changedon

from llama_index.tools.changedon import USER_AGENT, ChangedOnToolSpec


class Wire:
    def __init__(self, status=200, body=None):
        self.status, self.body, self.seen = status, body or {"result": {"ok": True}}, []

    def __call__(self, url, headers):
        self.seen.append(url)
        return self.status, {}, json.dumps(self.body).encode()


def tools_on(wire, names=None):
    return ChangedOnToolSpec(names, client=changedon.Client(send=wire, pause=0)).to_tool_list()


class Tools(unittest.TestCase):
    def test_every_tool_of_the_catalogue_is_there_with_its_schema(self):
        tools = tools_on(Wire())
        self.assertEqual([tool.metadata.name for tool in tools], changedon.TOOLS)
        for tool, definition in zip(tools, changedon.TOOL_DEFINITIONS):
            sent = tool.metadata.to_openai_tool()["function"]
            self.assertEqual(sent["description"], definition["description"])
            self.assertEqual(sent["parameters"]["properties"], definition["inputSchema"]["properties"])
            self.assertEqual(sent["parameters"].get("required", []), definition["inputSchema"].get("required", []))
            model = tool.metadata.fn_schema.model_json_schema()
            self.assertEqual(sorted(model["properties"]), sorted(definition["inputSchema"]["properties"]))
            self.assertEqual(sorted(model.get("required", [])), sorted(definition["inputSchema"].get("required", [])))

    def test_a_tool_call_runs_on_the_rest_api_and_returns_its_json(self):
        wire = Wire(body={"result": {"added": 2}})
        (compare,) = tools_on(wire, ["compare_source_days"])
        output = compare.call(source="amf-psan", **{"from": "2026-12-01", "to": "2026-12-09"})
        self.assertEqual(json.loads(output.content)["result"], {"added": 2})
        self.assertFalse(output.is_error)
        self.assertEqual(wire.seen, ["https://changedon.com/api/v1/compare_source_days?source=amf-psan&from=2026-12-01&to=2026-12-09"])

    def test_a_status_comes_short_unless_the_model_asks_for_the_rows(self):
        wire = Wire()
        (status,) = tools_on(wire, ["check_entity_status"])
        status.call(value="Coinbase", topic="banks")
        status.call(value="Coinbase", topic="banks", detail="full")
        self.assertEqual([url.split("detail=")[1].split("&")[0] for url in wire.seen], ["short", "full"])

    def test_an_error_answer_comes_back_as_text_for_the_model(self):
        (source,) = tools_on(Wire(404, {"error": "unknown source nope"}), ["get_source"])
        self.assertEqual(source.call(source="nope").content, "Error: unknown source nope")

    def test_the_default_client_names_this_package(self):
        self.assertEqual(USER_AGENT, "llama-index-tools-changedon/0.1.1")
        self.assertEqual(ChangedOnToolSpec().client.user_agent, USER_AGENT)

    def test_an_unknown_name_is_refused(self):
        with self.assertRaisesRegex(ValueError, "unknown tool nope"):
            ChangedOnToolSpec(["nope"])


if __name__ == "__main__":
    unittest.main()
