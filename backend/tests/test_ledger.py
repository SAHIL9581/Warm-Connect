"""End-to-end ledger invariants: pledge -> receive -> allocate -> deliver -> complete."""

import pytest

from app import repo
from app.engine.allocation import run_allocation
from app.engine.ledger import LedgerError, complete, deliver, pledge_view, receive_pledge
from app.models import DeliverBody, ItemQty


def _invariant(store, pid):
    t = pledge_view(store, pid)["totals"]
    for row in t["by_item"].values():
        assert row["delivered"] + row["in_transit"] + row["at_hub"] == row["received"]
        assert min(row.values()) >= 0
    return t


def test_full_story(store):
    receive_pledge(store, "p3")  # Rahul & family: 10 blankets + 6 child kits at East Hub
    with pytest.raises(LedgerError):
        receive_pledge(store, "p3")
    _invariant(store, "p3")

    res = run_allocation(store, dry_run=False)
    assert res["committed"] and res["missions"]
    for lots in repo.all_lots(store).values():
        assert all(lot.qty_remaining >= 0 for lot in lots)

    p1_missions = [m for m in repo.missions(store)
                   if any(r.pledge_id == "p1" for ai in m.load for r in ai.lots)]
    assert p1_missions, "donor-first FIFO should move Ananya's blankets tonight"
    m = p1_missions[0]
    s = m.stops[0]
    with pytest.raises(LedgerError):  # delivered <= allocated
        deliver(store, m.id, s.id, DeliverBody(delivered=[ItemQty(item=s.items[0].item, qty=s.items[0].qty + 1)]))
    deliver(store, m.id, s.id, DeliverBody(delivered=[ItemQty(item=ai.item, qty=ai.qty) for ai in s.items]))
    with pytest.raises(LedgerError):
        deliver(store, m.id, s.id, DeliverBody(delivered=[]))
    t = _invariant(store, "p1")
    assert t["delivered"] > 0
    view = pledge_view(store, "p1")
    assert view["zones_reached"] and "donor_email" not in view["pledge"]
    need = repo.need(store, s.need_id)
    assert need.status in ("fulfilled", "partially_fulfilled")

    for pm in p1_missions:  # undelivered stops come back to the hub
        complete(store, pm.id)
    t = _invariant(store, "p1")
    assert t["in_transit"] == 0
    assert repo.mission(store, m.id).status == "completed"
    for st in repo.mission(store, m.id).stops[1:]:
        n = repo.need(store, st.need_id)
        assert n.status in ("open", "partially_fulfilled", "fulfilled")
    assert repo.feed(store)


def test_partial_delivery_updates_need(store):
    run_allocation(store, dry_run=False)
    m = repo.missions(store)[0]
    s = m.stops[0]
    first = s.items[0]
    deliver(store, m.id, s.id, DeliverBody(delivered=[ItemQty(item=first.item, qty=1)]))
    n = repo.need(store, s.need_id)
    assert n.status == "partially_fulfilled"
    assert next(i for i in n.items if i.item == first.item).qty_fulfilled == 1
