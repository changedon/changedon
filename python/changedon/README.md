# changedon

Python client for [changedon.com](https://changedon.com), which keeps one version per day of public registers and open data sets (financial regulators, medicine agencies, official journals, statistics offices) and computes the rows added, modified and removed between two days. Each version has its SHA-256 and a proof page.

Standard library only. Answers come as tables. No key, no account.

```sh
pip install changedon            # Python 3.9 or later, no dependency
pip install "changedon[pandas]"  # adds Table.to_pandas()
```

## One register between two dates

```python
import changedon

changed = changedon.changes("amf-psan", "2026-12-08", "2026-12-22")
changed                  # one line per row added, modified or removed
changed.meta["counts"]   # complete, even when the rows are cut at 100
changed.to_pandas()
```

## One company in every register

```python
status = changedon.entity_status("coinbase", "crypto-licences")   # one line per register, with status and proof
rows = changedon.search("coinbase")                               # the changed rows that carry the name
rows = changedon.search(scheme="lei", id="894500C1QM5XBU31PT95")  # or an exact identifier
```

## A reference value

```python
changedon.reference()                                           # the references kept
changedon.reference("ecb-deposit-facility-rate", value="4.00")  # the value today, since when, and whether 4.00 still holds
```

Notebooks, run each day against the live site, to open in Colab: [one register between two dates](https://colab.research.google.com/github/changedon/changedon/blob/main/python/changedon/examples/01-register-between-two-dates.ipynb), [one company in every register](https://colab.research.google.com/github/changedon/changedon/blob/main/python/changedon/examples/02-one-company-in-every-register.ipynb), [a reference value](https://colab.research.google.com/github/changedon/changedon/blob/main/python/changedon/examples/03-reference-value.ipynb). Their files: [examples](https://github.com/changedon/changedon/tree/main/python/changedon/examples).

## Functions

| Function | Returns |
| --- | --- |
| `sources(query, topic, country)` | Table of the registers kept, with their identifiers |
| `source(source)` | The record of one register: publisher, licence, days kept, columns |
| `changes(source, start, end)` | Table of the rows added, modified and removed between two days, day by day: a row modified three times counts three times |
| `search(query)` or `search(scheme=, id=)` | Table of the changed rows that carry words or an identifier, in every register |
| `entity_status(value, topic)` | Table: one firm in every licence register and warning list of a topic |
| `reference(reference, value, date)` | Table: a reference value on a day, or the list of references |
| `rows(source, date, query=...)` | Table of rows of the version kept on a day |
| `present(source, value, date)` | Whether a value is in the version kept on a day |
| `version(source, date)` | The SHA-256 and the proof page of the version kept on a day |
| `latest_file(source)` | Table: the whole file of the last day kept |
| `download_latest(source, path)` | Writes that file as `.csv` or `.parquet` |
| `call(tool, **arguments)` | Any tool of the [REST API](https://changedon.com/openapi.json), raw answer |

A `Table` has `rows`, `columns`, `meta` (counts, proof, the page to cite), `notice`, and `to_records()`, `to_pandas()`, `to_csv()`. It displays itself in a notebook.

## What is served

- The rows of the last 30 days, the whole file of the last day kept, and the answer about one company, one identifier or one value at any date.
- For an older day: the fact, the counts, the date, the SHA-256 and the proof page. `changes()` then returns no rows and says so in `notice`. Copying the older history in bulk requires a written agreement ([legal](https://changedon.com/legal/)).
- `latest_file()` and `download_latest()` read the file once, when called. A past day answers 403 `past_day`.
- Limits per IP address: 1 000 calls per hour, 30 whole files per hour. The client waits 1 second between two calls and never retries; a 429 raises `RateLimited`.

Each register stays under the licence of its publisher: `latest_file(...).meta` and `source(...)` name it, with the attribution to give. Each answer carries a `cite` address; give it when reporting a fact read here.

MIT licence. Code: [github.com/changedon/changedon](https://github.com/changedon/changedon).
