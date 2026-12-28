import os, secrets, hashlib
from contextlib import asynccontextmanager
from collections import Counter
from datetime import timedelta
from pathlib import Path
from typing import Literal
from fastapi import (
    FastAPI,
    APIRouter,
    Depends,
    Request,
    Response,
    HTTPException,
    UploadFile,
    Header,
)
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StrictInt
from sqlalchemy import update, select, func
from .db import (
    Base,
    Session,
    engine,
    now,
    today,
    purge,
    seed,
    wipe,
    owned,
    Workspace,
    Product,
    Order,
    Log,
)
from .sheets import sheet, sample, parse, plan, MAX


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(engine)
    with Session.begin() as db:
        purge(db)
    yield


app = FastAPI(
    title="Faro · Commerce API",
    version="2.0",
    lifespan=lifespan,
    description="Run POST /api/session with X-Faro set to 1. Read GET /api/state and use its version as X-Version for each change. Refresh the version after every write. Use fictional data only.",
)
cookie = "faro_session"
protected = bool(os.getenv("FARO_ADMIN_PASSWORD"))
transitions = {
    "pending": ["paid", "cancelled"],
    "paid": ["packing"],
    "packing": ["delivered"],
    "delivered": [],
    "cancelled": [],
}


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.method not in ("GET", "HEAD") and (
        req.headers.get("x-faro") != "1"
        or req.headers.get("sec-fetch-site") == "cross-site"
    ):
        return Response(status_code=403)
    if (
        not req.headers.get("content-length", "0").isdigit()
        or int(req.headers.get("content-length", "0")) > MAX + 16384
    ):
        return Response(status_code=413)
    res = await call_next(req)
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Referrer-Policy"] = "no-referrer"
    if req.url.path.startswith("/api"):
        res.headers["Cache-Control"] = "no-store"
    if req.url.path not in ["/docs", "/redoc", "/docs/oauth2-redirect"]:
        res.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"
        )
    return res


def write_header(x_faro: Literal["1"] = Header(alias="X-Faro", examples=["1"])):
    """Expose the pre-body middleware requirement to OpenAPI clients."""
    return x_faro


mutations = APIRouter(dependencies=[Depends(write_header)])


def connection():
    with Session.begin() as db:
        yield db


DB = Depends(connection, scope="function")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current(request: Request, db=DB):
    w = db.get(Workspace, digest(request.cookies.get(cookie, "")))
    if not w or w.expires <= now():
        raise HTTPException(401, "expired")
    return w


User = Depends(current, scope="function")


def allow(w, *roles):
    if w.role not in roles:
        raise HTTPException(403, "denied")


def write(w=User, db=DB, expected_version: int = Header(alias="X-Version")):
    # Conditional update takes the writer lock even on SQLite. Rollback includes expected_version.
    result = db.execute(
        update(Workspace)
        .where(Workspace.id == w.id, Workspace.version == expected_version)
        .values(version=expected_version + 1)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise HTTPException(409, "stale")
    db.refresh(w)
    return w


Writer = Depends(write, scope="function")


def event(db, w, action, target, changes=None):
    db.add(
        Log(
            owner=w.id,
            revision=w.version,
            actor=w.role,
            action=action,
            target=str(target),
            changes=changes or [],
        )
    )


def inventory(db, w):
    return {x.sku: x for x in db.scalars(owned(Product, w).order_by(Product.sku))}


def reservations(db, w):
    reserved = Counter()
    for o in db.scalars(owned(Order, w).where(Order.stage == "pending")):
        for l in o.lines:
            reserved[l["sku"]] += l["qty"]
    return reserved


@app.get("/health")
def health():
    return {"ok": True}


@mutations.post("/api/session")
def start(req: Request, response: Response, db=DB):
    old = db.get(Workspace, digest(req.cookies.get(cookie, "")))
    if old and old.expires > now():
        return {"role": old.role}
    token = secrets.token_urlsafe(32)
    w = Workspace(
        id=digest(token),
        role="customer" if protected else "admin",
        expires=now() + timedelta(days=1),
    )
    db.add(w)
    db.flush()
    seed(db, w)
    response.set_cookie(
        cookie,
        token,
        httponly=True,
        samesite="strict",
        max_age=86400,
        secure=os.getenv("FARO_HTTPS") == "1",
    )
    return {"role": w.role}


@app.get("/api/state")
def state(w=User, db=DB):
    orders = owned(Order, w).order_by(Order.number.desc())
    if w.role == "customer":
        orders = orders.where(Order.number > 1260)
    logs = (
        []
        if w.role == "customer"
        else [
            l.public()
            for l in db.scalars(owned(Log, w).order_by(Log.revision.desc()).limit(100))
        ]
    )
    latest = db.scalar(
        owned(Log, w).where(Log.action != "role").order_by(Log.revision.desc()).limit(1)
    )
    return dict(
        version=w.version,
        role=w.role,
        protected=protected,
        today=today(),
        transitions=transitions,
        products=[x.public() for x in inventory(db, w).values()],
        orders=[o.public() for o in db.scalars(orders)],
        events=logs,
        undo=latest.revision
        if latest and latest.action == "import" and w.role == "admin"
        else None,
    )


class Login(BaseModel):
    role: Literal["admin", "operator", "customer"]
    password: str = Field(default="", max_length=256)


@mutations.post("/api/role")
def role(form: Login, w=Writer, db=DB):
    if protected and form.role != "customer":
        expected = os.getenv("FARO_" + form.role.upper() + "_PASSWORD", "")
        if not expected or not secrets.compare_digest(
            expected.encode(), form.password.encode()
        ):
            raise HTTPException(403, "denied")
    w.role = form.role
    event(db, w, "role", w.role)
    return {"role": w.role}


@mutations.post("/api/reset")
def reset(w=Writer, db=DB):
    allow(w, "admin")
    wipe(db, w.id)
    seed(db, w)
    event(db, w, "reset", "Faro")
    return {"ok": True}


@app.get("/api/events/{revision}")
def details(revision: int, w=User, db=DB):
    allow(w, "admin", "operator")
    log = db.get(Log, (w.id, revision))
    if not log:
        raise HTTPException(404, "missing")
    return log.changes


@app.get("/api/export/{fmt}")
def export(fmt: Literal["csv", "xlsx", "sample"], w=User, db=DB):
    allow(w, "admin", "operator")
    rows = (
        sample() if fmt == "sample" else [p.public() for p in inventory(db, w).values()]
    )
    return Response(
        sheet(rows, fmt),
        media_type="text/csv"
        if fmt == "csv"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="faro-'
            + fmt
            + (".csv" if fmt == "csv" else ".xlsx")
            + '"'
        },
    )


def batch(file, db, w):
    allow(w, "admin")
    rows = parse(file.file.read(MAX + 1), file.filename.lower().endswith(".xlsx"))
    return plan(rows, inventory(db, w), reservations(db, w))


@mutations.post("/api/preview")
def preview(file: UploadFile, w=User, db=DB):
    return batch(file, db, w)


def save(db, w, changes, kind):
    if any(x["error"] for x in changes):
        raise HTTPException(422, "invalid")
    for x in changes:
        db.merge(Product(owner=w.id, **x["after"]))
    event(db, w, kind, len(changes) if kind == "import" else changes[0]["sku"], changes)
    return {"count": len(changes)}


@mutations.post("/api/import")
def bulk(file: UploadFile, w=Writer, db=DB):
    return save(db, w, batch(file, db, w), "import")


@mutations.post("/api/undo/{revision}")
def undo(revision: int, w=Writer, db=DB):
    allow(w, "admin")
    log = db.scalar(
        owned(Log, w).where(Log.action != "role").order_by(Log.revision.desc()).limit(1)
    )
    if not log or log.action != "import" or log.revision != revision:
        raise HTTPException(409, "stale")
    for x in log.changes:
        if x["before"]:
            db.merge(Product(owner=w.id, **x["before"]))
        else:
            db.delete(db.get(Product, (w.id, x["sku"])))
    event(
        db,
        w,
        "undo",
        revision,
        [dict(sku=x["sku"], before=x["after"], after=x["before"]) for x in log.changes],
    )
    return {"ok": True}


class Item(BaseModel):
    sku: str
    name: str
    category: str
    price: int = Field(strict=True)
    stock: int = Field(strict=True)


@mutations.put("/api/product")
def product(p: Item, w=Writer, db=DB):
    allow(w, "admin")
    rows = [list(p.model_dump()), [str(v).strip() for v in p.model_dump().values()]]
    changes = plan(rows, inventory(db, w), reservations(db, w))
    if changes[0]["error"]:
        raise HTTPException(422, changes[0]["error"])
    return save(db, w, changes, "edit" if changes[0]["before"] else "add")


@mutations.delete("/api/product/{sku}")
def remove(sku: str, w=Writer, db=DB):
    allow(w, "admin")
    p = db.get(Product, (w.id, sku))
    if not p:
        raise HTTPException(404, "missing")
    if reservations(db, w)[sku]:
        raise HTTPException(409, "reserved")
    event(db, w, "delete", sku, [dict(sku=sku, before=p.public(), after=None)])
    db.delete(p)
    return {"ok": True}


class Purchase(BaseModel):
    cart: dict[str, StrictInt] = Field(min_length=1, max_length=500)
    delivery: Literal["pickup", "shipping"]
    profile: Literal["personal", "business"]
    method: Literal["card", "transfer"]


@mutations.post("/api/orders")
def checkout(body: Purchase, w=Writer, db=DB):
    products = inventory(db, w)
    lines = []
    changes = []
    for sku, qty in body.cart.items():
        p = products.get(sku)
        if not p or qty < 1 or qty > p.stock:
            raise HTTPException(409, "unavailable")
        before = p.public()
        lines.append(dict(**before, qty=qty))
        p.stock -= qty
        changes.append(dict(sku=sku, before=before, after=p.public()))
    num = (
        db.scalar(select(func.max(Order.number)).where(Order.owner == w.id)) or 1260
    ) + 1
    db.add(
        Order(
            owner=w.id,
            number=num,
            created=today(),
            stage="pending",
            lines=lines,
            total=sum(x["price"] * x["qty"] for x in lines),
            options=body.model_dump(exclude={"cart"}),
        )
    )
    event(db, w, "pending", num, changes)
    return dict(number=num)


@mutations.post("/api/orders/{number}/{stage}")
def advance(
    number: int,
    stage: Literal["paid", "cancelled", "packing", "delivered"],
    w=Writer,
    db=DB,
):
    o = db.get(Order, (w.id, number))
    if not o:
        raise HTTPException(404, "missing")
    if w.role == "customer" and (number <= 1260 or stage not in ("paid", "cancelled")):
        raise HTTPException(403, "denied")
    if stage not in transitions[o.stage]:
        raise HTTPException(409, "transition")
    changes = []
    if stage == "paid":
        o.paid = today()
    if stage == "cancelled":
        for line in o.lines:
            p = db.get(Product, (w.id, line["sku"]))
            before = p.public()
            p.stock += line["qty"]
            changes.append(dict(sku=p.sku, before=before, after=p.public()))
    o.stage = stage
    event(db, w, stage, number, changes)
    return dict(number=number, stage=stage)


app.include_router(mutations)

dist = Path(__file__).resolve().parents[1] / "web" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True))
