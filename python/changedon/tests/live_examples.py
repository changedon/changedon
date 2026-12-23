"""python3 tests/live_examples.py   Runs the three notebooks of examples/ against changedon.com, one call every 3 seconds."""
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))

import changedon  # noqa: E402

PAUSE_SECONDS = 3


def code_of(notebook):
    cells = json.loads(notebook.read_text(encoding="utf-8"))["cells"]
    code = ["".join(cell["source"]) for cell in cells if cell["cell_type"] == "code"]
    return [cell for cell in code if not cell.startswith("%")]


def run(notebook):
    names = {}
    for cell in code_of(notebook):
        exec(compile(cell, notebook.name, "exec"), names)
    tables = {name: value for name, value in names.items() if isinstance(value, changedon.Table)}
    assert tables, f"{notebook.name}: no table"
    return tables


def main():
    changedon._default.pause = PAUSE_SECONDS
    first = run(HERE.parent / "examples" / "01-register-between-two-dates.ipynb")
    assert first["changed"].meta["counts"] is not None and first["changed"].notice is None
    assert len(first["older"]) == 0 and first["older"].meta["rows_status"] == "past_series" and first["older"].notice
    assert len(first["today"]) > 100 and first["today"].meta["licence"] and first["today"].meta["kept"]
    second = run(HERE.parent / "examples" / "02-one-company-in-every-register.ipynb")
    assert "amf-psan" in second["status"]["source"] and len(second["rows"]) > 0
    third = run(HERE.parent / "examples" / "03-reference-value.ipynb")
    assert len(third["references"]) > 5 and third["rate"][0]["value"] and third["rate"][0]["matches"] in (True, False)
    for tables in (first, second, third):
        for name, table in tables.items():
            print(f"{name}: {len(table)} rows x {len(table.columns)} columns")
    print("3 notebooks passed")


if __name__ == "__main__":
    main()
