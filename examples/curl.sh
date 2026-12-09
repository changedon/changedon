#!/bin/sh
# The sources on a subject, then the last days one of them changed.
BASE=https://changedon.com/api/v1
curl -s "$BASE/list_sources?query=shortage"
curl -s "$BASE/latest_changes?source=amf-psan&days=5"
curl -s "$BASE/changes_between?source=amf-psan&from=2026-12-01&to=2026-12-09"
