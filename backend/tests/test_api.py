import httpx
from conftest import KEY, meteo_payload, points

from app.ai import gemini
from app.ai.schemas import ExtractedItem, NeedExtraction


def test_health_and_catalog(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["store"] == "memory" and h["gemini_configured"] is False
    cat = client.get("/api/catalog").json()
    assert len(cat["items"]) == 8 and {v["id"] for v in cat["vehicles"]} == {"bike", "auto", "car", "van"}


def test_zones_live_wvi(client, meteo):
    z = client.get("/api/zones").json()
    assert z["weather_source"] == "live" and len(z["zones"]) == 31
    row = z["zones"][0]
    assert {"wvi", "level", "components", "drivers", "surge", "tonight_min_feels_c"} <= row.keys()
    assert row["tonight_min_feels_c"] <= 7  # payload is 3..7 °C


def test_weather_down_falls_back(client, meteo, store):
    meteo.mock(side_effect=httpx.ConnectError("down"))
    z = client.get("/api/zones?refresh=true").json()
    assert z["weather_source"] == "default" and z["zones"][0]["tonight_min_feels_c"] == 6.0
    meteo.mock(side_effect=lambda req: httpx.Response(200, json=meteo_payload(points(req))))
    client.get("/api/zones?refresh=true")
    meteo.mock(side_effect=httpx.ConnectError("down"))
    assert client.get("/api/zones?refresh=true").json()["weather_source"] == "cached"


def test_parse_rules_then_gemini(client, monkeypatch):
    r = client.post("/api/needs/parse", json={"text": "Kashmere Gate flyover ke neeche 6 log, kambal nahi"}).json()
    assert r["source"] == "rules" and r["suggested_zone"]["id"] == "z01"

    async def fake(system, prompt, schema, temperature, store=None):
        assert '"""' in prompt and "KNOWN AREAS" in prompt
        return NeedExtraction(is_relief_request=True, people_count=6, children_count=9, elderly_count=0,
                              items=[ExtractedItem(item="blanket", qty=6), ExtractedItem(item="laptop", qty=1),
                                     ExtractedItem(item="quilt", qty=999)],
                              urgency="extreme", urgency_reason="r", location_text="Kashmere Gate flyover",
                              landmark_guess="Kashmere Gate ISBT flyover", notes_en="n", language_detected="klingon",
                              missing_info=[], safety_flags=[], confidence=3)

    monkeypatch.setattr(gemini, "generate", fake)
    r = client.post("/api/needs/parse", json={"text": "Kashmere Gate 6 log", "source": "voice"}).json()
    x = r["extraction"]
    assert r["source"] == "gemini" and r["suggested_zone"]["id"] == "z01"
    assert {i["item"]: i["qty"] for i in x["items"]} == {"blanket": 6, "quilt": 200}  # unknown dropped, clamped
    assert x["urgency"] == "medium" and x["language_detected"] == "other" and x["confidence"] == 1.0
    assert x["children_count"] == 6


def test_parse_validation(client):
    assert client.post("/api/needs/parse", json={"text": "x" * 1001}).status_code == 422
    err = client.post("/api/needs/parse", json={"text": ""}).json()
    assert err["error"]["code"] == "invalid_input"


def test_create_need_dedupe_and_merge(client):
    body = {"lat": 28.6685, "lon": 77.2292, "people_count": 6, "children_count": 2,
            "items": [{"item": "blanket", "qty": 6}], "urgency": "high", "location_text": "flyover",
            "reporter_contact": "+91 98123 45621", "raw_text": "test"}
    dup = client.post("/api/needs/check-duplicate", json=body).json()["candidates"]
    assert dup and dup[0]["id"] in ("n01", "n02")
    n = client.post("/api/needs", json=body).json()
    assert n["zone_id"] == "z01" and n["priority"] > 0
    assert "reporter_contact_masked" not in n and "raw_text" not in n  # private fields hidden publicly
    full = client.get(f"/api/needs/{n['id']}", headers=KEY).json()
    assert full["reporter_contact_masked"] == "91xxxxxxxx21"
    merged = client.post(f"/api/needs/{n['id']}/merge-into/n01").json()
    assert merged["id"] == "n01" and merged["people_count"] == 7
    assert client.get(f"/api/needs/{n['id']}").json()["status"] == "cancelled"


def test_needs_sorted_by_priority(client):
    ns = client.get("/api/needs?status=open").json()
    assert [n["priority"] for n in ns] == sorted((n["priority"] for n in ns), reverse=True)


def test_coordinator_guard(client):
    assert client.post("/api/demo/reset").status_code == 401
    assert client.post("/api/allocations/run", json={"dry_run": False}).status_code == 401
    assert client.post("/api/pledges/p3/receive").status_code == 401
    assert client.patch("/api/needs/n01", json={"urgency": "low"}).status_code == 401
    assert client.post("/api/allocations/run", json={"dry_run": True}).status_code == 200


def test_emails_never_listed(client):
    assert all("email" not in v for v in client.get("/api/volunteers").json())
    assert all("donor_email" not in p for p in client.get("/api/pledges").json())
    r = client.post("/api/volunteers", json={"name": "Test V", "email": "t@example.com", "lat": 28.6, "lon": 77.2,
                                             "vehicle": "bike"})
    assert r.status_code == 201 and "email" not in r.json()
    assert client.post("/api/volunteers", json={"name": "X", "lat": 28.6, "lon": 77.2,
                                                "vehicle": "rocket"}).status_code == 422


def test_full_flow_and_impact(client):
    p = client.post("/api/pledges", json={"donor_display_name": "Judge", "hub_id": "h1",
                                          "items": [{"item": "blanket", "qty": 20}]}).json()
    pid = p["pledge"]["id"]
    assert p["totals"]["awaiting_dropoff"] == 20
    assert client.post(f"/api/pledges/{pid}/receive", headers=KEY).json()["totals"]["at_hub"] == 20

    preview = client.post("/api/allocations/run", json={"dry_run": True}).json()
    assert not preview["committed"] and client.get("/api/missions").json() == []
    res = client.post("/api/allocations/run", json={"dry_run": False}, headers=KEY).json()
    assert res["committed"] and res["summary"]["missions"] == len(res["missions"]) > 0

    m = res["missions"][0]
    assert client.post(f"/api/missions/{m['id']}/accept").json()["status"] == "accepted"
    s = m["stops"][0]
    up = client.post("/api/uploads/presign", json={"content_type": "image/jpeg"}).json()
    assert client.put(up["url"], content=b"\xff\xd8fakejpeg", headers={"content-type": "image/jpeg"}).status_code == 200
    d = client.post(f"/api/missions/{m['id']}/stops/{s['id']}/deliver",
                    json={"delivered": [{"item": i["item"], "qty": i["qty"]} for i in s["items"]],
                          "photo_key": up["key"]}).json()
    assert d["stops"][0]["status"] == "delivered" and d["stops"][0]["photo_url"]
    assert client.get(d["stops"][0]["photo_url"]).status_code == 200
    assert client.get(f"/api/missions/{m['id']}/brief?lang=hi").json()["source"] == "rules"
    assert client.post(f"/api/missions/{m['id']}/complete").json()["status"] == "completed"

    imp = client.get("/api/impact").json()
    assert imp["deliveries"] >= 1 and imp["missions_completed"] == 1 and imp["feed"][0]["text"]
    outbox = client.get("/api/outbox").json()
    assert any(o["audience"].startswith("volunteer:") for o in outbox)


def test_nightwatch_and_reset(client):
    r = client.post("/api/nightwatch/run", headers=KEY).json()
    assert r["summary"]["brief_source"] == "rules" and r["brief"]["priority_zones"]
    assert any(z for z in r["summary"]["surge_zones"])  # feels 3 °C in the mock -> surges
    assert client.get("/api/nightwatch/latest").json()["brief"]["headline"]
    audiences = {o["audience"] for o in client.get("/api/outbox").json()}
    assert {"coordinator", "volunteer"} <= audiences
    assert client.post("/api/demo/reset", headers=KEY).json()["needs"] == 17


def test_bad_upload_key_rejected(client):
    assert client.put("/api/uploads/local/../../etc/passwd", content=b"x",
                      headers={"content-type": "image/jpeg"}).status_code in (400, 404)
    assert client.post("/api/uploads/presign", json={"content_type": "text/html"}).status_code == 422


async def test_nightwatch_subscribes_coordinator_once(store, meteo, monkeypatch):
    from app.config import get_settings
    from app.engine import nightwatch

    class FakeSns:
        kind, subs, sent = "sns", [], []

        def subscribe(self, email, audiences):
            self.subs.append((email, audiences))

        def publish(self, audience, subject, message):
            self.sent.append(audience)

    fake = FakeSns()
    monkeypatch.setattr(nightwatch, "get_notifier", lambda s: fake)
    monkeypatch.setattr(get_settings(), "coordinator_email", "ops@example.org")
    await nightwatch.run_nightwatch(store)
    await nightwatch.run_nightwatch(store)
    assert fake.subs == [("ops@example.org", ["coordinator"])]
    assert "coordinator" in fake.sent


def _need(lat, lon, place="bus stand ke paas"):
    return {"lat": lat, "lon": lon, "people_count": 4, "items": [{"item": "blanket", "qty": 4}],
            "urgency": "high", "location_text": place}


def test_report_anywhere_in_india_gets_a_zone(client):
    a = client.post("/api/needs", json=_need(23.2599, 77.4126, "Bhopal station ke bahar")).json()  # no seed zone near
    zones = {z["id"]: z for z in client.get("/api/zones").json()["zones"]}
    assert a["zone_id"].startswith("za") and zones[a["zone_id"]]["name"] == "Bhopal station ke bahar"
    assert zones[a["zone_id"]]["city"] == "Other areas" and zones[a["zone_id"]]["tonight_min_feels_c"] is not None
    b = client.post("/api/needs", json=_need(23.27, 77.42)).json()  # ~1.5 km away: same zone
    assert b["zone_id"] == a["zone_id"]
    near_lko = client.post("/api/needs", json=_need(26.95, 81.05)).json()  # 30 km out of Lucknow
    assert next(z for z in client.get("/api/zones").json()["zones"] if z["id"] == near_lko["zone_id"])["city"] == "Lucknow"
    assert client.post("/api/needs", json=_need(51.5, -0.12)).status_code == 422  # outside India


def test_allocation_stays_within_each_city(client):
    from app.geo import MAX_HUB_KM, MAX_VOLUNTEER_KM, haversine_km

    client.post("/api/needs", json=_need(23.2599, 77.4126))  # Bhopal: no hub within range
    res = client.post("/api/allocations/run", json={"dry_run": True}).json()
    vols = {v["id"]: v for v in client.get("/api/volunteers").json()}
    hubs = {h["id"]: h for h in client.get("/api/hubs").json()}
    assert {hubs[m["hub_id"]]["city"] for m in res["missions"]} >= {"Delhi", "Srinagar", "Lucknow", "Kolkata"}
    for m in res["missions"]:
        v = vols[m["volunteer_id"]]
        assert haversine_km(v["lat"], v["lon"], m["hub_lat"], m["hub_lon"]) <= MAX_VOLUNTEER_KM
        assert all(haversine_km(s["lat"], s["lon"], m["hub_lat"], m["hub_lon"]) <= MAX_HUB_KM for s in m["stops"])
    assert any(u["reason"] == "no_hub_nearby" for u in res["unmet"])


def test_generic_place_words_do_not_pick_another_city(client):
    r = client.post("/api/needs/parse", json={"text": "Bhopal railway station ke bahar 5 log hain, kambal nahi hai"}).json()
    assert r["suggested_zone"] is None and r["suggested_lat"] is None
    r = client.post("/api/needs/parse", json={"text": "Charbagh station ke paas 4 log, kambal chahiye"}).json()
    assert r["suggested_zone"]["id"] == "zlk1"
