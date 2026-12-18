from app.engine.wvi import build_snapshot, level, wvi
from app.models import Zone

Z = Zone(id="z", name="Z", lat=28.6, lon=77.2, radius_km=1, landmarks=[], unsheltered_est=800,
         shelter_capacity=0, elderly_child_share=0.45)


def test_max_score_when_everything_is_bad():
    r = wvi(Z, tonight_min_feels_c=0, open_need_people=60)
    assert r["wvi"] == 100 and r["level"] == "critical"
    assert all(v == 100 for v in r["components"].values())


def test_warm_well_sheltered_zone_is_watch():
    z = Z.model_copy(update={"unsheltered_est": 40, "shelter_capacity": 400, "elderly_child_share": 0.0})
    r = wvi(z, tonight_min_feels_c=14, open_need_people=0)
    assert r["wvi"] == round(100 * 0.25 * 0.05) and r["level"] == "watch"


def test_formula_weights():
    z = Z.model_copy(update={"unsheltered_est": 400, "shelter_capacity": 100, "elderly_child_share": 0.225})
    r = wvi(z, tonight_min_feels_c=6, open_need_people=30)
    expected = 100 * (0.35 * 0.5 + 0.25 * 0.5 + 0.15 * 0.75 + 0.15 * 0.5 + 0.10 * 0.5)
    assert r["wvi"] == round(expected)
    assert "Feels like 6 °C tonight" in r["drivers"]
    assert any("Shelter beds cover only 25%" in d for d in r["drivers"])


def test_levels():
    assert [level(x) for x in (0, 29, 30, 54, 55, 74, 75, 100)] == [
        "watch", "watch", "elevated", "elevated", "high", "high", "critical", "critical"]


def test_surge_by_cold_or_jump():
    wx = {"z": {"tonight_min_feels_c": 8.0, "tonight_min_temp_c": 9, "max_wind_kmh": 5}}
    prev = {"zones": [{"zone_id": "z", "wvi": 40}]}
    snap = build_snapshot([Z], wx, {"z": 0}, prev, "live")
    assert snap["zones"][0]["surge"] is True  # rose >= 10 vs previous
    snap2 = build_snapshot([Z], wx, {"z": 0}, {"zones": [{"zone_id": "z", "wvi": snap["zones"][0]["wvi"]}]}, "live")
    assert snap2["zones"][0]["surge"] is False
    wx["z"]["tonight_min_feels_c"] = 5.0
    assert build_snapshot([Z], wx, {}, None, "live")["zones"][0]["surge"] is True
