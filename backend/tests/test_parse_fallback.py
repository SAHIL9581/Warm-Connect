import pytest

from app import repo
from app.ai.fallback import parse_text

CASES = [
    # (text, people, children, elderly, urgency, zone, must_have_items, lang)
    ("Kashmere Gate flyover ke neeche 6 log hain, 2 bachche, kambal nahi hai",
     6, 2, 0, "high", "z01", {"blanket": 6, "child_kit": 2}, "hinglish"),
    ("यमुना पुश्ता के पास 14 लोग हैं, 3 बच्चे और 2 बुजुर्ग, तिरपाल चाहिए",
     14, 3, 2, "medium", "z02", {"tarpaulin": 3, "child_kit": 3}, "hi"),
    ("9 people sleeping in the open near Old Delhi station, they haven't eaten",
     9, 0, 0, "high", "z03", {"hot_meal": 9}, "en"),
    ("सीलमपुर मेट्रो के नीचे एक माँ, नवजात बच्चा और बूढ़ी दादी, बच्चा काँप रहा है",
     None, 1, 1, "critical", "z10", {"child_kit": 1}, "hi"),
    ("AIIMS gate 2 ke bahar 12 log, 4 buzurg, 20 razai chahiye",
     12, 0, 4, "medium", "z08", {"quilt": 20}, "hinglish"),
    ("Around 11 mandi workers near Azadpur mandi need sweaters this week",
     11, 0, 0, "low", "z12", {"jacket": 11}, "en"),
]


@pytest.mark.parametrize("text,people,children,elderly,urgency,zone,items,lang", CASES)
def test_fallback_cases(store, text, people, children, elderly, urgency, zone, items, lang):
    x = parse_text(text, repo.zones(store))
    assert x.is_relief_request and x.confidence == 0.4
    if people is not None:
        assert x.people_count == people
    assert x.people_count >= x.children_count + x.elderly_count
    assert (x.children_count, x.elderly_count, x.urgency, x.language_detected) == (children, elderly, urgency, lang)
    got = {i.item: i.qty for i in x.items}
    for k, v in items.items():
        assert got.get(k) == v, (k, got)
    assert all(1 <= q <= 200 for q in got.values())
    from app.geo import match_zone

    assert match_zone(f"{x.landmark_guess} {x.location_text}", repo.zones(store)).id == zone


def test_medical_emergency_flag(store):
    x = parse_text("Nizamuddin dargah ke paas ek budhe aadmi behosh pade hain", repo.zones(store))
    assert x.urgency == "critical" and "medical emergency" in x.safety_flags and "112" in x.urgency_reason


def test_not_a_request(store):
    x = parse_text("What is the cricket score today?", repo.zones(store))
    assert not x.is_relief_request and x.items == []


def test_family_defaults_to_four(store):
    x = parse_text("ek family Okhla mandi ke paas kambal chahiye", repo.zones(store))
    assert x.people_count == 4 and {i.item: i.qty for i in x.items}["blanket"] == 4
