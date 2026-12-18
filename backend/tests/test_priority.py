from datetime import UTC, datetime, timedelta

from app.engine.priority import priority
from app.models import Need, NeedItem

NOW = datetime(2026, 12, 18, 20, tzinfo=UTC)


def need(**kw) -> Need:
    base = dict(id="n", created_at=NOW, lat=0, lon=0, zone_id="z", people_count=1,
                items=[NeedItem(item="blanket", qty=1)], urgency="high")
    return Need(**{**base, **kw})


def test_formula():
    n = need(urgency="critical", people_count=20, children_count=1, created_at=NOW - timedelta(hours=12))
    expected = 1.0 * (0.5 + 0.5 * 0.8) * 1.4 + 0.15 + 0.2 * 0.5
    assert priority(n, 80, NOW) == round(expected, 4)


def test_ordering_signals():
    assert priority(need(urgency="critical"), 50, NOW) > priority(need(urgency="high"), 50, NOW)
    assert priority(need(), 90, NOW) > priority(need(), 10, NOW)
    assert priority(need(people_count=15), 50, NOW) > priority(need(people_count=2), 50, NOW)
    assert priority(need(elderly_count=1), 50, NOW) > priority(need(), 50, NOW)
    assert priority(need(created_at=NOW - timedelta(hours=10)), 50, NOW) > priority(need(), 50, NOW)


def test_caps():
    a = priority(need(people_count=20, created_at=NOW - timedelta(hours=24)), 50, NOW)
    b = priority(need(people_count=200, created_at=NOW - timedelta(hours=96)), 50, NOW)
    assert a == b
