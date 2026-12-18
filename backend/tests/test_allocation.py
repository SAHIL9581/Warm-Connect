from datetime import UTC, datetime, timedelta

from app.catalog import VEHICLES, volume
from app.engine.allocation import allocate, fifo_order, split_items, take
from app.models import AllocItem, Hub, LotRef, Need, NeedItem, StockLot, Volunteer

NOW = datetime(2026, 12, 18, 20, tzinfo=UTC)
HUB = Hub(id="h1", name="Hub", lat=28.64, lon=77.24, address="", open_hours="")


def lot(id, item, qty, pledge="OPENING", days=5):
    return StockLot(id=id, hub_id="h1", item=item, qty_remaining=qty, pledge_id=pledge,
                    received_at=NOW - timedelta(days=days))


def need(id, items, pr, lat=28.65, lon=77.23, people=4):
    return Need(id=id, created_at=NOW, lat=lat, lon=lon, zone_id="z", people_count=people,
                items=[NeedItem(item=i, qty=q) for i, q in items], urgency="high", priority=pr)


def vol(id, vehicle, lat=28.64, lon=77.24):
    return Volunteer(id=id, name=f"V {id}", lat=lat, lon=lon, vehicle=vehicle)


def run(needs, lots, vols, busy=frozenset(), flight=None):
    return allocate(needs, [HUB], {"h1": lots}, vols, set(busy), flight or {}, {"z": 80}, {"z": "Zone"}, NOW)


def test_fifo_donor_first_then_oldest():
    lots = [lot("open", "blanket", 50, days=10), lot("new", "blanket", 5, "p2", days=1),
            lot("old", "blanket", 5, "p1", days=3)]
    ordered = [x.id for x in fifo_order(lots)]
    assert ordered == ["old", "new", "open"]
    refs = take(fifo_order(lots), "blanket", 7)
    assert [(r.lot_id, r.qty) for r in refs] == [("old", 5), ("new", 2)]


def test_higher_priority_gets_stock_first_when_short():
    lots = [lot("l1", "blanket", 5)]
    r = run([need("low", [("blanket", 5)], 0.3), need("high", [("blanket", 5)], 0.9)], lots,
            [vol("v1", "car"), vol("v2", "car")])
    got = {s.need_id for m in r["missions"] for s in m.stops}
    assert got == {"high"}
    assert r["unmet"] == [{"need_id": "low", "zone_name": "Zone", "item": "blanket", "qty": 5, "reason": "no_stock"}]


def test_stock_never_negative_and_partial_recorded():
    lots = [lot("l1", "blanket", 3), lot("l2", "quilt", 10)]
    r = run([need("n", [("blanket", 8), ("quilt", 2)], 0.5)], lots, [vol("v1", "van")])
    alloc = {ai.item: ai.qty for m in r["missions"] for ai in m.load}
    assert alloc == {"blanket": 3, "quilt": 2}
    assert r["unmet"][0]["qty"] == 5
    assert lots[0].qty_remaining == 3  # input untouched: engine works on copies


def test_capacity_never_exceeded_and_stops_unique():
    lots = [lot("l1", "blanket", 500), lot("l2", "warm_kit", 500)]
    needs = [need(f"n{i}", [("blanket", 4), ("warm_kit", 4)], 0.5 + i / 100, lat=28.6 + i / 200) for i in range(14)]
    vols = [vol("b", "bike"), vol("a", "auto"), vol("c", "car"), vol("v", "van")]
    r = run(needs, lots, vols)
    seen = []
    for m in r["missions"]:
        assert m.volume_used <= m.capacity == VEHICLES[m.vehicle]["capacity"]
        assert volume(m.load) == m.volume_used
        assert len(m.stops) <= 8
        assert [s.seq for s in m.stops] == list(range(1, len(m.stops) + 1))
        seen += [s.need_id for s in m.stops]
    assert len(seen) == len(set(seen))
    covered = set(seen) | {u["need_id"] for u in r["unmet"]}
    assert covered == {n.id for n in needs}


def test_oversized_need_is_split_across_missions():
    lots = [lot("l1", "blanket", 100)]
    r = run([need("big", [("blanket", 30)], 0.9)], lots, [vol("c1", "car"), vol("c2", "car")])  # 60 units > 40
    assert len(r["missions"]) == 2
    assert sum(ai.qty for m in r["missions"] for ai in m.load) == 30


def test_no_volunteer_returns_stock_and_reports():
    lots = [lot("l1", "blanket", 10)]
    r = run([need("n", [("blanket", 4)], 0.9)], lots, [vol("v1", "car")], busy={"v1"})
    assert r["missions"] == []
    assert r["unmet"][0]["reason"] == "no_volunteer"


def test_in_flight_quantities_are_not_allocated_twice():
    lots = [lot("l1", "blanket", 50)]
    r = run([need("n", [("blanket", 6)], 0.9)], lots, [vol("v1", "car")], flight={"n": {"blanket": 6}})
    assert r["missions"] == [] and r["unmet"] == []


def test_split_items_keeps_lots_consistent():
    ai = AllocItem(item="blanket", qty=10, lots=[LotRef(lot_id="a", pledge_id="p1", qty=4),
                                                LotRef(lot_id="b", pledge_id="OPENING", qty=6)])
    chunk, rest = split_items([ai], cap=10)  # 5 blankets fit
    assert chunk[0].qty == 5 and [(r.lot_id, r.qty) for r in chunk[0].lots] == [("a", 4), ("b", 1)]
    assert rest[0].qty == 5 and [(r.lot_id, r.qty) for r in rest[0].lots] == [("b", 5)]


def test_summary_critical_zone_coverage():
    lots = [lot("l1", "blanket", 100)]
    r = run([need("n", [("blanket", 4)], 0.9, people=4)], lots, [vol("v1", "car")])
    s = r["summary"]
    assert s["critical_zone_coverage"] == 1.0 and s["people_covered"] == 4 and s["missions"] == 1


def test_performance_50_needs_15_volunteers():
    import time

    lots = [lot(f"l{i}", it, 300) for i, it in enumerate(["blanket", "warm_kit", "child_kit", "hot_meal"])]
    needs = [need(f"n{i}", [("blanket", 3), ("warm_kit", 3), ("hot_meal", 2)], i / 50,
                  lat=28.5 + (i % 10) / 30, lon=77.1 + (i // 10) / 20) for i in range(50)]
    vols = [vol(f"v{i}", ["bike", "auto", "car", "van"][i % 4]) for i in range(15)]
    t = time.perf_counter()
    run(needs, lots, vols)
    assert time.perf_counter() - t < 1.0
