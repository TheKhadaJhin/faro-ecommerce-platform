"""Bounded spreadsheet reader and atomic change planning."""

import csv, io, re, zipfile
from openpyxl import Workbook, load_workbook
from fastapi import HTTPException
from .db import seeds

columns = ["sku", "name", "category", "price", "stock"]
cats = {"audio", "keyboard", "mouse", "display"}
MAX = 1_000_000


def sheet(rows, fmt="xlsx"):
    data = [columns] + [[p[c] for c in columns] for p in rows]
    if fmt == "csv":
        out = io.StringIO()
        csv.writer(out, delimiter=";").writerows(data)
        return out.getvalue().encode("utf-8-sig")
    book = Workbook()
    ws = book.active
    ws.title = "Faro"
    ws.freeze_panes = "A2"
    for r in data:
        ws.append(r)
    for c, width in zip("ABCDE", [16, 32, 18, 15, 15]):
        ws.column_dimensions[c].width = width
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def sample():
    for i in range(500):
        k, n, c, p, s = seeds[i % 9]
        yield dict(
            sku=k if i < 9 else f"D-{i + 1:04}",
            name=n if i < 9 else f"{n} · {i + 1:03}",
            category=c,
            price=p + 1100 + i * 10,
            stock=11 + i % 40,
        )


def parse(raw, xlsx):
    if len(raw) > MAX:
        raise HTTPException(413, "large")
    try:
        if xlsx:
            buf = io.BytesIO(raw)
            with zipfile.ZipFile(buf) as z:
                if (
                    len(z.infolist()) > 80
                    or sum(x.file_size for x in z.infolist()) > 6_000_000
                ):
                    raise ValueError()
                if any(x.filename.endswith(".bin") for x in z.infolist()):
                    raise ValueError()
            book = load_workbook(buf, read_only=True, keep_links=False)
            try:
                if len(book.worksheets) != 1:
                    raise ValueError()
                ws = book.worksheets[0]
                if (ws.max_column or 0) > 5:
                    raise ValueError()
                if (ws.max_row or 0) > 501:
                    raise HTTPException(422, "size")
                ws.reset_dimensions()
                rows = list(ws.iter_rows(values_only=True, max_col=6, max_row=502))
                if any(r[5] is not None for r in rows):
                    raise ValueError()
                rows = [r[:5] for r in rows]
                if rows and not any(rows[0][3:]):
                    rows = [r[:3] if r[3:] == (None, None) else r for r in rows]
            finally:
                book.close()
        else:
            t = raw.decode("utf-8-sig")
            head = t.split("\n", 1)[0]
            sep = "\t" if "\t" in head else ";" if ";" in head else ","
            rows = []
            for row in csv.reader(io.StringIO(t), delimiter=sep, strict=True):
                rows.append(row)
                if len(rows) > 501:
                    break
        if not 2 <= len(rows) <= 501:
            raise HTTPException(422, "size")
        return [[str(v).strip() if v is not None else "" for v in row] for row in rows]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "format") from None


def plan(rows, products, reserved):
    alias = {
        "nombre": "name",
        "categoria": "category",
        "categoría": "category",
        "precio": "price",
    }
    keys = [alias.get(x.lower(), x.lower()) for x in rows[0]]
    if keys not in (columns, ["sku", "price", "stock"]):
        raise HTTPException(422, "header")
    changes = []
    seen = set()
    added = 0
    for i, r in enumerate(rows[1:], 2):
        v = dict(zip(keys, r))
        sku = v.get("sku", "").upper()
        old = products.get(sku)
        name = v.get("name", old.name if old else "")
        cat = v.get("category", old.category if old else "").lower()
        err = None
        if len(r) != len(keys):
            err = "columns"
        elif not re.fullmatch("[A-Z0-9][A-Z0-9_-]{0,23}", sku):
            err = "sku"
        elif sku in seen:
            err = "duplicate"
        elif not old and "name" not in keys:
            err = "unknown"
        elif not re.fullmatch(r"[\w][\w .,/()&+·″-]{0,79}", name):
            err = "name"
        elif cat not in cats:
            err = "category"
        elif not re.fullmatch("[0-9]{1,8}", v["price"]) or int(v["price"]) == 0:
            err = "price"
        elif (
            not re.fullmatch("[0-9]{1,7}", v["stock"])
            or int(v["stock"]) + reserved.get(sku, 0) > 9999999
        ):
            err = "stock"
        elif not old and len(products) + added >= 500:
            err = "capacity"
        seen.add(sku)
        after = None
        if not err:
            added += int(not old)
            after = dict(
                sku=sku,
                name=name,
                category=cat,
                price=int(v["price"]),
                stock=int(v["stock"]),
            )
        changes.append(
            dict(
                row=i,
                sku=sku[:24],
                before=old.public() if old else None,
                after=after,
                error=err,
            )
        )
    return changes
