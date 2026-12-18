"""Entity <-> single-table mapping (plan §8). All key formats live here."""

from __future__ import annotations

import time
from datetime import datetime

from app.models import Hub, LedgerEvent, Mission, Need, Pledge, StockLot, Volunteer, Zone, new_id, utcnow
from app.store import Store

DAY = 86400


def _iso(t: datetime) -> str:
    return t.isoformat()


def zones(store: Store) -> list[Zone]:
    return [Zone(**d) for d in store.query("ZONE")]


def hubs(store: Store) -> list[Hub]:
    return [Hub(**d) for d in store.query("HUB")]


def hub(store: Store, hub_id: str) -> Hub | None:
    d = store.get("HUB", hub_id)
    return Hub(**d) if d else None


# ---- needs ----
def needs(store: Store, statuses: set[str] | None = None) -> list[Need]:
    out = [Need(**d) for d in store.query("NEED")]
    return [n for n in out if not statuses or n.status in statuses]


def need(store: Store, need_id: str) -> Need | None:
    d = store.get("NEED", need_id)
    return Need(**d) if d else None


def save_need(store: Store, n: Need, check: bool = False) -> None:
    expect = n.version if check else None
    n.version += 1
    store.put("NEED", n.id, n.model_dump(mode="json"), expect_version=expect)


# ---- lots (FIFO by sort key) ----
def lot_sk(lot: StockLot) -> str:
    return f"{_iso(lot.received_at)}#{lot.id}"


def lots(store: Store, hub_id: str) -> list[StockLot]:
    return [StockLot(**d) for d in store.query(f"LOT#{hub_id}")]


def all_lots(store: Store) -> dict[str, list[StockLot]]:
    return {h.id: lots(store, h.id) for h in hubs(store)}


def lot_item(lot: StockLot) -> tuple[str, str, dict]:
    return (f"LOT#{lot.hub_id}", lot_sk(lot), lot.model_dump(mode="json"))


def save_lot(store: Store, lot: StockLot) -> None:
    store.put(*lot_item(lot))


def new_lot(hub_id: str, item: str, qty: int, pledge_id: str, at: datetime | None = None) -> StockLot:
    return StockLot(id=new_id("L"), hub_id=hub_id, item=item, qty_remaining=qty, pledge_id=pledge_id,
                    received_at=at or utcnow())


def stock_totals(store: Store, hub_id: str) -> dict[str, int]:
    tot: dict[str, int] = {}
    for lot in lots(store, hub_id):
        tot[lot.item] = tot.get(lot.item, 0) + lot.qty_remaining
    return tot


# ---- pledges ----
def pledges(store: Store) -> list[Pledge]:
    return [Pledge(**d) for d in store.query("PLEDGE")]


def pledge(store: Store, pledge_id: str) -> Pledge | None:
    d = store.get("PLEDGE", pledge_id)
    return Pledge(**d) if d else None


def save_pledge(store: Store, p: Pledge) -> None:
    store.put("PLEDGE", p.id, p.model_dump(mode="json"))


# ---- volunteers ----
def volunteers(store: Store) -> list[Volunteer]:
    return [Volunteer(**d) for d in store.query("VOL")]


def volunteer(store: Store, vid: str) -> Volunteer | None:
    d = store.get("VOL", vid)
    return Volunteer(**d) if d else None


def save_volunteer(store: Store, v: Volunteer) -> None:
    store.put("VOL", v.id, v.model_dump(mode="json"))


# ---- missions ----
def missions(store: Store) -> list[Mission]:
    return sorted((Mission(**d) for d in store.query("MISSION")), key=lambda m: m.created_at, reverse=True)


def mission(store: Store, mid: str) -> Mission | None:
    d = store.get("MISSION", mid)
    return Mission(**d) if d else None


def mission_item(m: Mission) -> tuple[str, str, dict]:
    return ("MISSION", m.id, m.model_dump(mode="json"))


def save_mission(store: Store, m: Mission, check: bool = False) -> None:
    expect = m.version if check else None
    m.version += 1
    store.put("MISSION", m.id, m.model_dump(mode="json"), expect_version=expect)


# ---- ledger + feed ----
def ledger_item(e: LedgerEvent) -> tuple[str, str, dict]:
    return (f"LEDGER#{e.pledge_id}", f"{_iso(e.t)}#{e.id}", e.model_dump(mode="json"))


def ledger(store: Store, pledge_id: str) -> list[LedgerEvent]:
    return [LedgerEvent(**d) for d in store.query(f"LEDGER#{pledge_id}")]


def add_feed(store: Store, data: dict) -> None:
    t = data.setdefault("t", _iso(utcnow()))
    store.put("FEED", f"{t}#{new_id()}", data, ttl=int(time.time()) + 30 * DAY)


def feed(store: Store, limit: int | None = None) -> list[dict]:
    return store.query("FEED", limit=limit, reverse=True)
