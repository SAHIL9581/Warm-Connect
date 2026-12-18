from datetime import UTC, datetime, timedelta

from app.engine.dedupe import candidates, jaccard
from app.models import Need, NeedItem

NOW = datetime(2026, 12, 18, 20, tzinfo=UTC)


def need(**kw) -> Need:
    base = dict(id="n1", created_at=NOW - timedelta(hours=2), lat=28.6684, lon=77.2291, zone_id="z01",
                people_count=7, items=[NeedItem(item="blanket", qty=7)], urgency="high")
    return Need(**{**base, **kw})


def test_jaccard():
    assert jaccard({"a"}, {"a"}) == 1
    assert jaccard({"a", "b"}, {"a"}) == 0.5
    assert jaccard(set(), set()) == 0


def test_nearby_similar_is_candidate():
    found = candidates(28.6686, 77.2294, {"blanket"}, 6, [need()], NOW)
    assert [c["id"] for c in found] == ["n1"] and found[0]["distance_m"] < 50


def test_far_old_or_different_are_not():
    assert candidates(28.70, 77.2294, {"blanket"}, 6, [need()], NOW) == []  # ~3.5 km away
    assert candidates(28.6686, 77.2294, {"blanket"}, 6, [need(created_at=NOW - timedelta(hours=13))], NOW) == []
    assert candidates(28.6686, 77.2294, {"hot_meal"}, 30, [need()], NOW) == []  # no item overlap, people far off
    assert candidates(28.6686, 77.2294, {"blanket"}, 6, [need(status="fulfilled")], NOW) == []


def test_people_close_counts_even_with_other_items():
    assert candidates(28.6686, 77.2294, {"hot_meal"}, 8, [need()], NOW)


def test_seed_has_a_duplicate_pair(store):
    from app import repo

    n2 = repo.need(store, "n02")
    assert n2.duplicate_of == "n01"
