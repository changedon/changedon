"""python3 examples/python.py  (standard library only)"""
import json
import urllib.parse
import urllib.request

BASE = "https://changedon.com/api/v1"


def call(tool, **params):
    url = f"{BASE}/{tool}?{urllib.parse.urlencode(params)}"
    with urllib.request.urlopen(url, timeout=60) as response:
        return json.load(response)["result"]


if __name__ == "__main__":
    sources = call("list_sources", query="esma")
    print(sources["count"], "sources")
    print(call("latest_changes", source="amf-psan", days=5))
