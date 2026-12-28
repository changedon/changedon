"""Calls to changedon.com over its public REST API, with the standard library only."""
import csv
import io
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from importlib import resources

from ._table import Table

BASE = "https://changedon.com"
VERSION = "0.1.1"
USER_AGENT = f"changedon-python/{VERSION}"
#: The days the API reads row by row; before them a comparison gives counts and proofs, not rows.
SERIES_DAYS = 30
SEARCH_PAGE = 50
#: The most rows one search reads: a question about one name or identifier, not a copy.
SEARCH_MAX = 500
ENTITY_PAGES = 5

CATALOGUE = json.loads(resources.files(__package__).joinpath("tools.json").read_text(encoding="utf-8"))
#: The tools of changedon.com/mcp, as the server lists them: name, title, description, inputSchema.
TOOL_DEFINITIONS = CATALOGUE["tools"]
TOOLS = [tool["name"] for tool in TOOL_DEFINITIONS]
_REQUIRED = {tool["name"]: tool["inputSchema"].get("required", []) for tool in TOOL_DEFINITIONS}


class ChangedOnError(Exception):
    """An error answer of changedon.com: its message, HTTP status, `reason_code` and the address it points to."""

    def __init__(self, message, status=None, reason_code=None, see=None):
        super().__init__(message)
        self.status = status
        self.reason_code = reason_code
        self.see = see


class RateLimited(ChangedOnError):
    """The hourly limit was reached; `retry_after` is the wait in seconds when the server gives one. Nothing is retried."""

    def __init__(self, message, retry_after=None, **details):
        super().__init__(message, **details)
        self.retry_after = retry_after


def _send(url, headers):
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.status, dict(response.headers.items()), response.read()
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers.items()), error.read()


def _given(value):
    return value is not None and value != "" and value != []


def _query(args):
    pairs = []
    for key, value in args.items():
        if not _given(value):
            continue
        if isinstance(value, bool):
            value = "true" if value else "false"
        elif isinstance(value, (list, tuple)):
            value = ",".join(str(item) for item in value)
        pairs.append((key, str(value)))
    return urllib.parse.urlencode(pairs)


def _error(status, headers, body):
    try:
        answer = json.loads(body)
    except ValueError:
        answer = {}
    message = answer.get("error") or f"HTTP {status}"
    details = {"status": status, "reason_code": answer.get("reason_code"), "see": answer.get("see")}
    if status == 429:
        wait = {key.lower(): value for key, value in headers.items()}.get("retry-after")
        return RateLimited(message, retry_after=int(wait) if wait and wait.isdigit() else None, **details)
    return ChangedOnError(message, **details)


def _flat_change(entry):
    """One changed row as one flat line: its columns, and for a modified row `changed` with before and after."""
    line = {key: value for key, value in entry.items() if key != "row"}
    row = entry.get("row") or {}
    if isinstance(row.get("key"), dict) and isinstance(row.get("changed"), dict):
        line["changed"] = row["changed"]
        line.update(row["key"])
        line.update({column: sides.get("after") for column, sides in row["changed"].items() if isinstance(sides, dict)})
    else:
        line.update(row)
    return line


def _proof_page(answer):
    return (answer.get("proof") or {}).get("page")


def _observed(answer):
    """What was seen to change around a value, in one sentence."""
    return (answer.get("observed") or {}).get("statement")


class Client:
    """A client of changedon.com. `pause` is the least time between two calls, in seconds."""

    def __init__(self, base=BASE, user_agent=USER_AGENT, pause=1.0, send=_send, sleep=time.sleep, clock=time.monotonic):
        self.base = base.rstrip("/")
        self.user_agent = user_agent
        self.pause = pause
        self._send = send
        self._sleep = sleep
        self._clock = clock
        self._last = None

    def _get(self, path, accept):
        if self._last is not None:
            wait = self.pause - (self._clock() - self._last)
            if wait > 0:
                self._sleep(wait)
        try:
            status, headers, body = self._send(f"{self.base}{path}", {"Accept": accept, "User-Agent": self.user_agent})
        finally:
            self._last = self._clock()
        if status >= 400:
            raise _error(status, headers, body)
        return headers, body

    def call(self, tool, **args):
        """Call one tool by its name with its arguments; returns the whole answer (`result`, `source`, `read_on`, `fingerprint`)."""
        if tool not in TOOLS:
            raise ValueError(f"unknown tool {tool}; tools: {', '.join(TOOLS)}")
        missing = [key for key in _REQUIRED[tool] if not _given(args.get(key))]
        if missing:
            raise ValueError(f"{tool} needs {', '.join(missing)}; nothing was sent")
        query = _query(args)
        _, body = self._get(f"/api/v1/{tool}{'?' + query if query else ''}", "application/json")
        answer = json.loads(body)
        if answer.get("error"):
            raise ChangedOnError(answer["error"], reason_code=answer.get("reason_code"), see=answer.get("see"))
        return answer

    def _result(self, tool, **args):
        return self.call(tool, **args)["result"]

    def sources(self, query=None, topic=None, country=None, limit=100, offset=None):
        """The registers kept, best matches first: identifier, name, publisher, jurisdiction, first and last day kept."""
        result = self._result("list_sources", query=query, topic=topic, country=country, limit=limit, offset=offset)
        return Table(result.pop("sources", []), meta=result)

    def source(self, source):
        """The record of one register: publisher, origin, licence, days kept, change days, columns."""
        return self._result("get_source", source=source)

    def version(self, source, date=None):
        """The version kept on a day (the last one by default): its SHA-256, its proof page, the address of its file when it is the last day."""
        return self._result("get_source_version", source=source, date=date)

    def changes(self, source, start, end, limit=100):
        """Rows added, modified and removed in one register between two days.

        `meta["counts"]` is always complete and adds up each day's changes, not the net gap between the two files:
        a row modified three times counts three times. Rows come for the last 30 days (`SERIES_DAYS`); for an older
        day the answer keeps counts, dates and proofs, `notice` says so, and `search` or `present` answer
        for one company or one value at any date.
        """
        result = self._result("compare_source_days", source=source, **{"from": start, "to": end}, limit=limit)
        rows = result.pop("rows", None)
        notice = result.get("message") if rows is None else None
        return Table([_flat_change(row) for row in rows or []], meta=result, notice=notice)

    def search(self, query=None, *, scheme=None, id=None, max_rows=SEARCH_PAGE, **filters):
        """The changed rows that carry words (`query`) or an identifier (`scheme` and `id`), in every register, newest first.

        One call returns 50 rows at most; a larger `max_rows` (500 at most) reads the next pages of the same question.
        Filters: source, topic, country, date, start, end, kind, order.
        """
        if not _given(query) and not (_given(scheme) and _given(id)):
            raise ValueError("search needs query, or scheme with id; nothing was sent")
        if max_rows > SEARCH_MAX:
            raise ValueError(f"max_rows is {SEARCH_MAX} at most; nothing was sent")
        for ours, theirs in (("start", "from"), ("end", "to")):
            if ours in filters:
                filters[theirs] = filters.pop(ours)
        rows, offset, result = [], None, {}
        while len(rows) < max_rows:
            limit = min(SEARCH_PAGE, max_rows - len(rows))
            result = self._result("search_changes", query=query, scheme=scheme, id=id, limit=limit, offset=offset, **filters)
            rows += result.pop("rows", None) or []
            offset = result.get("next_offset")
            if offset is None:
                break
        return Table(rows, meta=result)

    def entity_status(self, value, topic, country=None, date=None):
        """One firm in every licence register and warning list of a topic: one line per register, with its status and proof."""
        answers, offset, result = [], None, {}
        for _ in range(ENTITY_PAGES):
            result = self._result("check_entity_status", value=value, topic=topic, country=country, date=date, offset=offset)
            answers += result.pop("answers", None) or []
            offset = result.get("next_offset")
            if offset is None:
                break
        columns = ["source", "name", "publisher", "jurisdiction", "role", "status", "kept", "rows_matching", "rows_ended", "proof", "check", "last_change", "observed"]
        lines = [
            {
                **{column: answer.get(column) for column in columns},
                "proof": _proof_page(answer),
                "last_change": (answer.get("last_change") or {}).get("date"),
                "observed": _observed(answer),
            }
            for answer in answers
        ]
        return Table(lines, columns=columns, meta={**result, "answers": answers})

    def reference(self, reference=None, value=None, date=None):
        """A reference value (a minimum wage, a policy rate, an index) on a day, today by default.

        Without `reference`: the list of references. With `value`: `matches` says whether that value still holds.
        `observed` gives in one sentence since when the value holds and the one before, or why none is known.
        """
        result = self._result("check_reference_value", reference=reference, value=value, date=date)
        if not _given(reference):
            return Table(result.pop("references", []), meta=result)
        believed = result.get("believed") or {}
        line = {
            **{key: result.get(key) for key in ("reference", "name", "publisher", "jurisdiction", "unit", "date", "value", "period", "since")},
            "previous_value": (result.get("previous") or {}).get("value"),
            "next_value": (result.get("next") or {}).get("value"),
            "next_from": (result.get("next") or {}).get("from"),
            "observed": _observed(result),
            "believed": believed.get("value"),
            "matches": believed.get("matches"),
            "proof": _proof_page(result),
            "cite": (result.get("cite") or {}).get("url"),
        }
        return Table([line], meta=result)

    def rows(self, source, date=None, limit=100, **filters):
        """Rows of the version kept on a day (the last one by default). Filters: query, column and value, match, fields, offset."""
        result = self._result("get_source_rows", source=source, date=date, limit=limit, **filters)
        columns = result.get("columns") or []
        rows = [dict(zip(columns, row)) if isinstance(row, list) else row for row in result.pop("rows", None) or []]
        return Table(rows, columns=columns or None, meta=result, notice=None if rows or result.get("readable", True) else result.get("message"))

    def present(self, source, value, date=None, match=None):
        """Whether a value is in the version kept on a day; `source` is one identifier or a list of up to 20."""
        many = isinstance(source, (list, tuple))
        return self._result("check_value_presence", **{"sources" if many else "source": source}, value=value, date=date, match=match)

    def _file(self, source, extension):
        headers, body = self._get(f"/api/v1/files/{urllib.parse.quote(source, safe='')}/latest.{extension}", "*/*")
        named = {key.lower(): value for key, value in headers.items()}
        meta = {
            "source": source,
            "kept": named.get("x-changedon-kept"),
            "licence": named.get("x-changedon-licence"),
            "attribution": named.get("x-changedon-attribution"),
            "sha256": named.get("x-changedon-version-sha256"),
            "link": named.get("link"),
        }
        return meta, body

    def latest_file(self, source):
        """The whole file of the LAST day kept of one register, as a table.

        Only the last day is served whole (a past day answers 403 `past_day`). The file is read once, when
        you call this, and nothing is written. `meta` carries the day kept, the licence of the publisher
        and the attribution to give.
        """
        meta, body = self._file(source, "csv")
        reader = csv.reader(io.StringIO(body.decode("utf-8-sig")))
        columns = next(reader, [])
        return Table([dict(zip(columns, row)) for row in reader], columns=columns, meta=meta)

    def download_latest(self, source, path):
        """Write the whole file of the LAST day kept to `path` (`.csv` or `.parquet`), once; returns the day kept, the licence and the attribution."""
        extension = str(path).rsplit(".", 1)[-1].lower()
        if extension not in ("csv", "parquet"):
            raise ValueError("path must end with .csv or .parquet; nothing was sent")
        meta, body = self._file(source, extension)
        with open(path, "wb") as file:
            file.write(body)
        return {**meta, "path": str(path), "bytes": len(body)}
