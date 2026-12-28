"""Integration tests run against an isolated database (never the app database)."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory
import io
import pytest
from openpyxl import load_workbook
from fastapi.testclient import TestClient
from concurrent.futures import ThreadPoolExecutor

tmp = TemporaryDirectory()
os.environ["DATABASE_URL"] = os.getenv(
    "TEST_DATABASE_URL", "sqlite:///" + str(Path(tmp.name) / "test.db")
)
os.environ.pop("FARO_ADMIN_PASSWORD", None)
from api import main as m
from api.db import Session, Workspace, now
from api.sheets import parse


@pytest.fixture
def c():
    with TestClient(m.app, headers={"X-Faro": "1", "X-Version": "0"}) as client:
        assert client.post("/api/session").is_success
        yield client


def state(c):
    r = c.get("/api/state")
    r.raise_for_status()
    c.headers.update({"X-Version": str(r.json()["version"])})
    return r.json()


def product(c, sku):
    return next(x for x in state(c)["products"] if x["sku"] == sku)


def order(c, cart=None):
    return c.post(
        "/api/orders",
        json=dict(
            cart=cart if cart is not None else {"AU-05": 2},
            delivery="shipping",
            profile="business",
            method="transfer",
        ),
    )


def bulk(c, b, name="a.csv", action="import"):
    return c.post("/api/" + action, files={"file": (name, b)})


def test_docs_health(c):
    assert c.get("/health").json() == {"ok": True}
    assert "/api/orders" in c.get("/openapi.json").json()["paths"]
    schema = c.get("/openapi.json").json()["paths"]
    for path in schema.values():
        for method, operation in path.items():
            if method in ("post", "put", "delete"):
                assert any(
                    p["name"] == "X-Faro" and p["required"]
                    for p in operation["parameters"]
                )
    assert c.get("/docs").is_success
    assert c.post("/api/session").json()["role"] == "admin"
    assert c.post("/api/reset", headers={"X-Faro": "0"}).status_code == 403


def test_500_undo(c):
    before = state(c)["products"]
    f = c.get("/api/export/sample").content
    rows = bulk(c, f, "sample.xlsx", "preview").json()
    assert len(rows) == 500 and sum(not x["before"] for x in rows) == 491
    assert state(c)["products"] == before
    assert bulk(c, f, "sample.xlsx").json() == {"count": 500}
    s = state(c)
    assert len(s["products"]) == 500
    assert len(c.get("/api/events/1").json()) == 500
    assert (
        bulk(
            c, b"sku;name;category;price;stock\nNEW;Headphones;audio;199;1"
        ).status_code
        == 422
    )
    assert c.post("/api/undo/1").is_success
    assert state(c)["products"] == before
    assert c.post("/api/undo/1").status_code == 409


def test_atomic_row500(c):
    book = load_workbook(io.BytesIO(c.get("/api/export/sample").content))
    book.active["D501"] = "=1+1"
    buf = io.BytesIO()
    book.save(buf)
    assert bulk(c, buf.getvalue(), "x.xlsx", "preview").json()[-1]["error"] == "price"
    assert bulk(c, buf.getvalue(), "x.xlsx").status_code == 422
    assert len(state(c)["products"]) == 9 and state(c)["version"] == 0


@pytest.mark.parametrize(
    "row,reason",
    [
        ("AU-05;1;2", "duplicate"),
        ("ZZ;1;1", "unknown"),
        ("KB-07;-2;0", "price"),
        ("KB-07;0;0", "price"),
        ("KB-07;3;1.3", "stock"),
        ("KB-07;7", "columns"),
        ("=Z;1;2", "sku"),
    ],
)
def test_bad_batch(c, row, reason):
    b = "sku;price;stock\nAU-05;22;10\n" + row
    assert bulk(c, b, action="preview").json()[-1]["error"] == reason
    assert bulk(c, b).status_code == 422
    assert product(c, "AU-05")["price"] == 47000


@pytest.mark.parametrize(
    "file,name,code",
    [
        (b"foo", "x.xlsx", 422),
        (b"", "x.csv", 422),
        (b"foo\na", "x.csv", 422),
        (b"a\n" * 502, "x.csv", 422),
        (b"1" * 1000001, "a.csv", 413),
    ],
)
def test_bounds(c, file, name, code):
    assert bulk(c, file, name).status_code == code


def test_paste_price_history(c):
    assert order(c).is_success
    state(c)
    assert bulk(c, "SKU\tprecio\tstock\nAU-05\t90\t2").is_success
    s = state(c)
    assert s["orders"][0]["total"] == 94000
    assert s["orders"][0]["options"]["profile"] == "business"
    assert product(c, "AU-05")["price"] == 90
    assert c.delete("/api/product/AU-05").status_code == 409
    assert c.post("/api/orders/1261/paid").is_success
    assert state(c)["undo"] is None
    assert c.post("/api/undo/2").status_code == 409


@pytest.mark.parametrize("fmt", ["csv", "xlsx"])
def test_export(c, fmt):
    assert bulk(c, "sku;price;stock\nAU-05;47000;99999").is_success
    state(c)
    assert c.post("/api/orders/1258/cancelled").is_success
    assert product(c, "AU-05")["stock"] == 100000
    assert c.post("/api/orders/1258/cancelled").status_code == 409
    assert bulk(c, c.get("/api/export/" + fmt).content, "test." + fmt).is_success


def test_invalid_cart(c):
    assert order(c, {}).status_code == 422
    assert order(c, {"AU-05": True}).status_code == 422
    for cart in (
        {"AU-05": 4},
        {"KB-07": 1},
        {"AU-05": 1, "MO-03": 99},
        {"NONE": 1},
        {"MO-03": -1},
    ):
        assert order(c, cart).status_code == 409
    assert product(c, "AU-05")["stock"] == 3


def test_payment_timing(c):
    yesterday = next(o for o in state(c)["orders"] if o["number"] == 1248)
    assert yesterday["paid"] is None and yesterday["created"] < state(c)["today"]
    for stage, code in [
        ("packing", 409),
        ("paid", 200),
        ("paid", 409),
        ("cancelled", 409),
        ("packing", 200),
        ("delivered", 200),
        ("delivered", 409),
    ]:
        assert c.post("/api/orders/1248/" + stage).status_code == code
        s = state(c)
    assert len(s["events"]) == 3
    assert next(o for o in s["orders"] if o["number"] == 1248)["paid"] == s["today"]


def test_concurrency(c):
    def buy(_):
        return order(c, {"AU-05": 3}).status_code

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(buy, [1, 2])) == [200, 409]
    assert product(c, "AU-05")["stock"] == 0


def test_permissions(c, monkeypatch):
    monkeypatch.setattr(m, "protected", True)
    monkeypatch.setenv("FARO_ADMIN_PASSWORD", "test-only")
    monkeypatch.setenv("FARO_OPERATOR_PASSWORD", "local-only")

    def role(r, p=""):
        res = c.post("/api/role", json=dict(role=r, password=p))
        state(c)
        return res.status_code

    assert role("customer") == 200
    assert not state(c)["orders"]
    assert c.get("/api/export/csv").status_code == 403
    assert c.get("/api/events/1").status_code == 403
    assert c.post("/api/orders/1248/paid").status_code == 403
    assert order(c).is_success
    state(c)
    assert c.post("/api/orders/1261/paid").is_success
    state(c)
    assert c.post("/api/orders/1261/packing").status_code == 403
    assert role("admin", "wrong") == 403
    assert role("operator", "local-only") == 200
    assert c.post("/api/reset").status_code == 403
    assert c.delete("/api/product/MO-03").status_code == 403
    assert c.post("/api/orders/1261/packing").is_success
    state(c)
    assert role("admin", "test-only") == 200
    assert c.post("/api/reset").is_success
    assert len(state(c)["orders"]) == 221


def test_isolation(c):
    with TestClient(m.app, headers={"X-Faro": "1"}) as other:
        assert other.get("/api/state").status_code == 401
        other.post("/api/session")
        assert order(c).is_success
        assert product(other, "AU-05")["stock"] == 3
        assert product(c, "AU-05")["stock"] == 1
    with Session.begin() as db:
        w = db.get(Workspace, m.digest(c.cookies[m.cookie]))
        w.expires = now()
    assert c.get("/api/state").status_code == 401
    with Session.begin() as db:
        assert m.purge(db) >= 1


def test_crud(c):
    data = dict(name="Wave", category="audio", price=99, stock=1, sku="NEW")
    for key in ["name", "category"]:
        assert c.put("/api/product", json={**data, key: "=A2"}).status_code == 422
    assert c.put("/api/product", json=data).is_success
    assert product(c, "NEW") == data
    assert c.put("/api/product", json={**data, "price": 44}).is_success
    assert product(c, "NEW")["price"] == 44
    assert c.delete("/api/product/NEW").is_success
    state(c)
    assert c.delete("/api/product/NEW").status_code == 404
    assert c.get("/api/events/500").status_code == 404
    assert c.post("/api/orders/7777/paid").status_code == 404


@pytest.mark.parametrize("case", ["twosheets", "extra", "row501", "short"])
def test_workbook_structure(c, case):
    from openpyxl import Workbook

    book = Workbook()
    ws = book.active
    ws.append(["sku", "price", "stock"])
    ws.append(["AU-05", 100, 1])
    if case == "twosheets":
        book.create_sheet()
    if case == "extra":
        ws["F2"] = 99
    if case == "row501":
        ws["A502"] = "KB-01"
    out = io.BytesIO()
    book.save(out)
    res = bulk(c, out.getvalue(), "batch.xlsx")
    if case == "short":
        assert res.is_success and product(c, "AU-05")["price"] == 100
    else:
        assert res.status_code == 422 and product(c, "AU-05")["price"] == 47000
