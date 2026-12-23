"""Python client for changedon.com: what changed in a public register, on which day, with the proof."""
from ._client import (
    BASE,
    SERIES_DAYS,
    TOOL_DEFINITIONS,
    TOOLS,
    USER_AGENT,
    VERSION,
    ChangedOnError,
    Client,
    RateLimited,
)
from ._table import Table

__version__ = VERSION
_default = Client()

call = _default.call
sources = _default.sources
source = _default.source
version = _default.version
changes = _default.changes
search = _default.search
entity_status = _default.entity_status
reference = _default.reference
rows = _default.rows
present = _default.present
latest_file = _default.latest_file
download_latest = _default.download_latest

__all__ = [
    "BASE", "SERIES_DAYS", "TOOL_DEFINITIONS", "TOOLS", "USER_AGENT", "VERSION",
    "ChangedOnError", "Client", "RateLimited", "Table",
    "call", "sources", "source", "version", "changes", "search", "entity_status",
    "reference", "rows", "present", "latest_file", "download_latest",
]
