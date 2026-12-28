"""python3 -m unittest discover -s tests   (no network)"""
import json
import os
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import changedon  # noqa: E402
from changedon import ChangedOnError, Client, RateLimited, Table  # noqa: E402


class Wire:
    """Answers in order, and remembers what was asked."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.seen = []
        self.agents = []

    def __call__(self, url, headers):
        self.seen.append(url)
        self.agents.append(headers["User-Agent"])
        status, headers, body = self.answers.pop(0)
        return status, headers, body if isinstance(body, bytes) else json.dumps(body).encode()


def client(*answers, **options):
    wire = Wire(*answers)
    return Client(send=wire, pause=0, **options), wire


def ok(result):
    return 200, {}, {"result": result}


class Calls(unittest.TestCase):
    def test_a_call_names_its_agent_and_encodes_its_arguments(self):
        api, wire = client(ok({"added": 2}))
        self.assertEqual(api.call("compare_source_days", source="amf-psan", **{"from": "2026-12-01", "to": "2026-12-09"})["result"], {"added": 2})
        self.assertEqual(wire.seen, ["https://changedon.com/api/v1/compare_source_days?source=amf-psan&from=2026-12-01&to=2026-12-09"])
        self.assertEqual(wire.agents, [f"changedon-python/{changedon.VERSION}"])

    def test_nothing_leaves_for_an_unknown_tool_or_a_missing_argument(self):
        api, wire = client()
        with self.assertRaisesRegex(ValueError, "unknown tool nope"):
            api.call("nope")
        with self.assertRaisesRegex(ValueError, "compare_source_days needs to; nothing was sent"):
            api.call("compare_source_days", source="amf-psan", **{"from": "2026-12-01"})
        with self.assertRaisesRegex(ValueError, "search needs query, or scheme with id"):
            api.search(source="amf-psan")
        with self.assertRaisesRegex(ValueError, "max_rows is 500 at most"):
            api.search("coinbase", max_rows=501)
        self.assertEqual(wire.seen, [])

    def test_an_error_answer_raises_with_its_reason(self):
        api, _ = client((403, {}, {"error": "Only the last kept day is served", "reason_code": "past_day", "see": "https://changedon.com/x"}))
        with self.assertRaises(ChangedOnError) as raised:
            api.latest_file("amf-psan")
        self.assertEqual((raised.exception.status, raised.exception.reason_code, raised.exception.see), (403, "past_day", "https://changedon.com/x"))

    def test_the_hourly_limit_raises_once_and_is_not_retried(self):
        api, wire = client((429, {"Retry-After": "120"}, {"error": "limit reached"}))
        with self.assertRaises(RateLimited) as raised:
            api.source("amf-psan")
        self.assertEqual(raised.exception.retry_after, 120)
        self.assertEqual(len(wire.seen), 1)

    def test_two_calls_are_spaced_by_the_pause(self):
        now, slept = [100.0], []
        wire = Wire(ok({}), ok({}))

        def sleep(seconds):
            slept.append(round(seconds, 3))
            now[0] += seconds

        api = Client(send=wire, pause=1.0, sleep=sleep, clock=lambda: now[0])
        api.source("a")
        now[0] += 0.25
        api.source("b")
        self.assertEqual(slept, [0.75])


class Tables(unittest.TestCase):
    def test_changes_are_one_flat_line_per_row(self):
        api, wire = client(ok({
            "counts": {"added": 1, "modified": 1},
            "rows": [
                {"change": "added", "seen_on": "2026-12-02", "row": {"lei": "A", "name": "Acme"}},
                {"change": "modified", "seen_on": "2026-12-17", "row": {"key": {"lei": "B"}, "changed": {"name": {"before": "Old", "after": "New"}}}},
            ],
        }))
        table = api.changes("amf-psan", "2026-12-01", "2026-12-20")
        self.assertIn("from=2026-12-01&to=2026-12-20&limit=100", wire.seen[0])
        self.assertEqual(table.columns, ["change", "seen_on", "lei", "name", "changed"])
        self.assertEqual(table["name"], ["Acme", "New"])
        self.assertEqual(table[1]["changed"], {"name": {"before": "Old", "after": "New"}})
        self.assertEqual(table.meta["counts"], {"added": 1, "modified": 1})
        self.assertIsNone(table.notice)

    def test_a_comparison_older_than_the_window_says_so_and_asks_nothing_more(self):
        api, wire = client(ok({"rows": None, "rows_status": "past_series", "series_days": 30, "changed": True, "message": "the rows of this comparison are not returned"}))
        table = api.changes("amf-psan", "2026-10-20", "2026-12-20")
        self.assertEqual((len(table), table.notice), (0, "the rows of this comparison are not returned"))
        self.assertEqual(table.meta["rows_status"], "past_series")
        self.assertIn("notice: the rows", repr(table))
        self.assertEqual(len(wire.seen), 1)
        self.assertEqual(changedon.SERIES_DAYS, 30)

    def test_search_reads_the_next_pages_of_one_question_up_to_max_rows(self):
        api, wire = client(ok({"rows": [{"source": "a"}] * 50, "next_offset": 50, "total": 70}), ok({"rows": [{"source": "b"}] * 20, "next_offset": None, "total": 70}))
        table = api.search("coinbase", max_rows=80, start="2026-01-01")
        self.assertEqual((len(table), table.meta["total"]), (70, 70))
        self.assertEqual(wire.seen, [
            "https://changedon.com/api/v1/search_changes?query=coinbase&limit=50&from=2026-01-01",
            "https://changedon.com/api/v1/search_changes?query=coinbase&limit=30&offset=50&from=2026-01-01",
        ])

    def test_search_makes_one_call_by_default(self):
        api, wire = client(ok({"rows": [{"source": "a"}] * 50, "next_offset": 50}))
        self.assertEqual(len(api.search(scheme="lei", id="X")), 50)
        self.assertEqual(wire.seen, ["https://changedon.com/api/v1/search_changes?scheme=lei&id=X&limit=50"])

    def test_entity_status_gives_one_line_per_register(self):
        api, _ = client(ok({"listed_in": ["amf-psan"], "next_offset": None, "answers": [
            {"source": "amf-psan", "name": "PSAN", "role": "register", "status": "listed", "kept": "2026-12-22", "proof": {"page": "https://changedon.com/proof/x/"}, "rows": [["a"]], "last_change": {"date": "2026-12-20"}, "observed": {"statement": "Kept since 2026-10-10."}},
        ]}))
        table = api.entity_status("coinbase", "crypto-licences")
        self.assertEqual(table[0]["status"], "listed")
        self.assertEqual(table[0]["proof"], "https://changedon.com/proof/x/")
        self.assertEqual((table[0]["last_change"], table[0]["observed"]), ("2026-12-20", "Kept since 2026-10-10."))
        self.assertEqual(table.meta["listed_in"], ["amf-psan"])
        self.assertEqual(table.meta["answers"][0]["rows"], [["a"]])

    def test_reference_lists_then_answers_for_one(self):
        api, wire = client(
            ok({"reference": None, "references": [{"reference": "fr-smic-hourly-gross", "unit": "EUR per hour"}]}),
            ok({"reference": "fr-smic-hourly-gross", "value": "12.51", "period": "2026-12", "previous": {"value": "12.31"}, "believed": {"value": "11.88", "matches": False}, "proof": {"page": "p"}, "cite": {"url": "c"}, "next": {"value": "12.8", "from": "2027-01-01"}, "observed": {"statement": "12.51 EUR per hour, since 2026-12-01; before: 12.31"}}),
        )
        self.assertEqual(api.reference()["reference"], ["fr-smic-hourly-gross"])
        line = api.reference("fr-smic-hourly-gross", value="11.88")[0]
        self.assertEqual((line["value"], line["previous_value"], line["believed"], line["matches"], line["proof"], line["cite"]), ("12.51", "12.31", "11.88", False, "p", "c"))
        self.assertEqual((line["next_value"], line["next_from"], line["observed"]), ("12.8", "2027-01-01", "12.51 EUR per hour, since 2026-12-01; before: 12.31"))
        self.assertTrue(wire.seen[1].endswith("check_reference_value?reference=fr-smic-hourly-gross&value=11.88"))

    def test_rows_and_sources_and_presence(self):
        api, wire = client(ok({"columns": ["a", "b"], "rows": [["1", "2"]], "rows_matching": 1}), ok({"sources": [{"source": "x"}], "total": 1}), ok({"present": True}))
        self.assertEqual(api.rows("amf-psan", query="coinbase").to_records(), [{"a": "1", "b": "2"}])
        self.assertEqual(api.sources("esma")["source"], ["x"])
        self.assertEqual(api.present(["a", "b"], "v"), {"present": True})
        self.assertIn("check_value_presence?sources=a%2Cb&value=v", wire.seen[2])

    def test_the_latest_file_is_one_request_and_carries_its_licence(self):
        headers = {"X-Changedon-Kept": "2026-12-22", "X-Changedon-Licence": "Licence Ouverte 2.0 (Etalab)", "X-Changedon-Attribution": "AMF, as kept by ChangedOn", "X-Changedon-Version-Sha256": "b9"}
        csv_bytes = "\ufeffname,country\nAcme,France\n\"Bolt, Inc\",Malte\n".encode()
        api, wire = client((200, headers, csv_bytes), (200, headers, b"PAR1"))
        table = api.latest_file("amf-psan")
        self.assertEqual(wire.seen, ["https://changedon.com/api/v1/files/amf-psan/latest.csv"])
        self.assertEqual(table.to_records(), [{"name": "Acme", "country": "France"}, {"name": "Bolt, Inc", "country": "Malte"}])
        self.assertEqual((table.meta["kept"], table.meta["licence"], table.meta["sha256"]), ("2026-12-22", "Licence Ouverte 2.0 (Etalab)", "b9"))
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "psan.parquet")
            done = api.download_latest("amf-psan", path)
            self.assertEqual((done["bytes"], done["kept"]), (4, "2026-12-22"))
            with open(path, "rb") as file:
                self.assertEqual(file.read(), b"PAR1")
            with self.assertRaisesRegex(ValueError, "must end with .csv or .parquet"):
                api.download_latest("amf-psan", os.path.join(folder, "psan.xlsx"))
        self.assertEqual(len(wire.seen), 2)

    def test_no_function_asks_for_a_dated_file(self):
        source = pathlib.Path(__file__).parent.joinpath("..", "src", "changedon", "_client.py").read_text(encoding="utf-8")
        self.assertEqual(source.count("/api/v1/files/"), 1)
        self.assertIn("/latest.{extension}", source)

    def test_a_table_shows_itself_and_exports(self):
        table = Table([{"a": 1, "b": {"x": "é"}}, {"a": 2, "c": "<i>"}])
        self.assertEqual(table.columns, ["a", "b", "c"])
        self.assertEqual(table.to_csv(), 'a,b,c\n1,"{""x"": ""é""}",\n2,,<i>\n')
        self.assertIn("&lt;i&gt;", table._repr_html_())
        self.assertIn("Table(2 rows x 3 columns)", repr(table))
        self.assertEqual(len(table), 2)

    def test_the_tools_are_those_of_the_catalogue(self):
        self.assertEqual(len(changedon.TOOLS), len(changedon.TOOL_DEFINITIONS))
        self.assertIn("compare_source_days", changedon.TOOLS)


if __name__ == "__main__":
    unittest.main()
