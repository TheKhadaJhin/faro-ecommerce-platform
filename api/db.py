"""One isolated workspace per browser. Accounting dates use Buenos Aires time."""

import os
from datetime import datetime, timedelta, timezone
from sqlalchemy import (
    JSON,
    Column,
    ForeignKey,
    String,
    Integer,
    Date,
    create_engine,
    BigInteger,
    CheckConstraint,
    select,
    delete,
)
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.types import DateTime

engine = create_engine(
    os.getenv("DATABASE_URL", "sqlite:///./faro.db"), pool_pre_ping=True
)
Session = sessionmaker(engine, expire_on_commit=False)
Base = declarative_base()


def today():
    return datetime.now(timezone(timedelta(hours=-3))).date()


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Workspace(Base):
    __tablename__ = "workspaces"
    id = Column(String(64), primary_key=True)
    version = Column(Integer, default=0, nullable=False)
    role = Column(String(12), nullable=False)
    expires = Column(DateTime, index=True, nullable=False)


class Product(Base):
    __tablename__ = "products"
    owner = Column(ForeignKey("workspaces.id"), primary_key=True)
    sku = Column(String(24), primary_key=True)
    name = Column(String(80), nullable=False)
    category = Column(String(20), nullable=False)
    stock = Column(Integer, nullable=False)
    price = Column(Integer, nullable=False)
    __table_args__ = (CheckConstraint("stock >= 0 AND price > 0"),)

    def public(self):
        return {
            k: getattr(self, k) for k in ("sku", "name", "category", "stock", "price")
        }


class Order(Base):
    __tablename__ = "orders"
    owner = Column(ForeignKey("workspaces.id"), primary_key=True)
    number = Column(Integer, primary_key=True)
    created = Column(Date, nullable=False)
    paid = Column(Date)
    stage = Column(String(15), nullable=False)
    lines = Column(JSON, nullable=False)
    total = Column(BigInteger, nullable=False)
    options = Column(JSON, nullable=False)

    def public(self):
        return {
            k: getattr(self, k)
            for k in ("number", "created", "paid", "stage", "lines", "total", "options")
        }


class Log(Base):
    __tablename__ = "events"
    owner = Column(ForeignKey("workspaces.id"), primary_key=True)
    revision = Column(Integer, primary_key=True)
    at = Column(DateTime, default=now, nullable=False)
    actor = Column(String(12), nullable=False)
    action = Column(String(32), nullable=False)
    target = Column(String(64), nullable=False)
    changes = Column(JSON, nullable=False)

    def public(self):
        return dict(
            revision=self.revision,
            at=self.at.isoformat() + "Z",
            actor=self.actor,
            action=self.action,
            target=self.target,
            count=len(self.changes),
        )


def owned(cls, w):
    return select(cls).where(cls.owner == w.id)


def wipe(db, owner):
    for cls in (Order, Product, Log):
        db.execute(delete(cls).where(cls.owner == owner))


def purge(db):
    # Scheduled externally or on startup. Only demo sessions expire.
    ids = db.scalars(
        select(Workspace.id).where(Workspace.expires <= now()).with_for_update()
    ).all()
    for owner in ids:
        wipe(db, owner)
        db.execute(delete(Workspace).where(Workspace.id == owner))
    return len(ids)


seeds = [
    ("KB-01", "Nube 75", "keyboard", 78900, 18),
    ("AU-02", "Arco Studio", "audio", 62500, 4),
    ("MO-03", "Prisma 27″", "display", 315000, 12),
    ("MS-04", "Brisa Mini", "mouse", 29900, 27),
    ("AU-05", "Punto Plus", "audio", 47000, 3),
    ("MO-06", "Lienzo 24″", "display", 229000, 9),
    ("KB-07", "Río 65", "keyboard", 54800, 0),
    ("MS-08", "Sur Pro", "mouse", 38700, 16),
    ("AU-09", "Órbita Air", "audio", 89900, 22),
]


def seed(db, w):
    products = [
        Product(owner=w.id, sku=k, name=n, category=c, price=p, stock=s)
        for k, n, c, p, s in seeds
    ]
    db.add_all(products)
    # Opening stock is already net of pending reservations.
    num = 1040
    for day, count in enumerate(
        [
            6,
            4,
            7,
            9,
            4,
            6,
            8,
            5,
            7,
            10,
            6,
            4,
            7,
            9,
            5,
            7,
            5,
            8,
            9,
            11,
            8,
            6,
            8,
            5,
            9,
            7,
            12,
            8,
            10,
            11,
        ]
    ):
        date = today() - timedelta(days=29 - day)
        for i in range(count):
            item = products[(num * 7 + (29 - day) * 2) % 9]
            qty = 2 if num % 7 == 0 else 1
            stage = (
                "delivered"
                if day < 27
                else ["pending", "paid", "packing", "delivered"][i % 4]
            )
            db.add(
                Order(
                    owner=w.id,
                    number=num,
                    created=date,
                    paid=None if stage == "pending" else date,
                    stage=stage,
                    lines=[{**item.public(), "qty": qty}],
                    total=item.price * qty,
                    options=dict(delivery="pickup", profile="personal", method="card"),
                )
            )
            num += 1
    db.flush()
