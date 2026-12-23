"""A small table: rows as dictionaries, shown in a notebook, handed to pandas on request."""
import csv
import html
import io
import json

SHOWN = 20


def _cell(value):
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


class Table:
    """Rows of one answer. `meta` holds what the answer says besides its rows (counts, proof, the page to cite); `notice` says why rows are missing when they are."""

    def __init__(self, rows=(), columns=None, meta=None, notice=None):
        self.rows = [dict(row) for row in rows]
        self.columns = list(columns) if columns is not None else _columns_of(self.rows)
        self.meta = dict(meta or {})
        self.notice = notice

    def __len__(self):
        return len(self.rows)

    def __iter__(self):
        return iter(self.rows)

    def __getitem__(self, key):
        if isinstance(key, str):
            return [row.get(key) for row in self.rows]
        return self.rows[key]

    def to_records(self):
        """The rows as a list of dictionaries."""
        return [dict(row) for row in self.rows]

    def to_pandas(self):
        """The rows as a pandas DataFrame; needs pandas (`pip install changedon[pandas]`)."""
        try:
            import pandas
        except ImportError as error:
            raise ImportError("to_pandas() needs pandas: pip install changedon[pandas]") from error
        frame = pandas.DataFrame(self.rows, columns=self.columns)
        frame.attrs.update(self.meta)
        return frame

    def to_csv(self, path=None):
        """Write the rows as CSV to `path`; without a path, return the CSV text."""
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(self.columns)
        for row in self.rows:
            writer.writerow([_cell(row.get(column)) for column in self.columns])
        if path is None:
            return out.getvalue()
        with open(path, "w", encoding="utf-8", newline="") as file:
            file.write(out.getvalue())
        return path

    def __repr__(self):
        head = f"Table({len(self.rows)} rows x {len(self.columns)} columns)"
        if self.notice:
            head += f"\nnotice: {self.notice}"
        lines = [" | ".join(self.columns)]
        lines += [" | ".join(_cell(row.get(column))[:40] for column in self.columns) for row in self.rows[:SHOWN]]
        if len(self.rows) > SHOWN:
            lines.append(f"... {len(self.rows) - SHOWN} more rows")
        return "\n".join([head] + (lines if self.columns else []))

    def _repr_html_(self):
        head = "".join(f"<th>{html.escape(column)}</th>" for column in self.columns)
        body = "".join(
            "<tr>" + "".join(f"<td>{html.escape(_cell(row.get(column)))}</td>" for column in self.columns) + "</tr>"
            for row in self.rows[:SHOWN]
        )
        foot = f"{len(self.rows)} rows x {len(self.columns)} columns"
        if len(self.rows) > SHOWN:
            foot += f", first {SHOWN} shown"
        notice = f"<p><strong>{html.escape(self.notice)}</strong></p>" if self.notice else ""
        return f"{notice}<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table><p>{foot}</p>"


def _columns_of(rows):
    columns = []
    for row in rows:
        for column in row:
            if column not in columns:
                columns.append(column)
    return columns
