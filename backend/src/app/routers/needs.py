import re

from fastapi import APIRouter, Depends, Header

from app import repo
from app.ai.service import clean_text, parse_need
from app.deps import ApiError, is_coordinator, not_found, require_coordinator, store_dep
from app.engine import dedupe
from app.engine.priority import priority
from app.engine.wvi import wvi_by_zone
from app.geo import AUTO_ZONE_KM, CITY_KM, haversine_km, nearest_zone
from app.models import DuplicateCheck, Need, NeedCreate, NeedItem, NeedPatch, ParseRequest, Zone, new_id, utcnow
from app.store import Store

router = APIRouter(prefix="/api/needs")
PRIVATE = {"raw_text", "reporter_contact_masked"}


def mask_contact(raw: str | None) -> str | None:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) < 6:
        return None
    return digits[:2] + "x" * (len(digits) - 4) + digits[-2:]


def view(n: Need, zone_names: dict, coordinator: bool) -> dict:
    d = n.model_dump(mode="json", exclude=None if coordinator else PRIVATE)
    d["zone_name"] = zone_names.get(n.zone_id, n.zone_id)
    return d


@router.post("/parse")
async def parse(body: ParseRequest, store: Store = Depends(store_dep)):
    return await parse_need(store, body.text, body.source)


@router.post("/check-duplicate")
def check_duplicate(body: DuplicateCheck, store: Store = Depends(store_dep)):
    open_needs = repo.needs(store, {"open", "assigned", "partially_fulfilled"})
    found = dedupe.candidates(body.lat, body.lon, {i.item for i in body.items}, body.people_count, open_needs, utcnow())
    return {"candidates": found}


def zone_for(store: Store, zones: list[Zone], lat: float, lon: float, place: str) -> Zone:
    """Nearest zone, or a new one when the report is far from every zone (anywhere in India)."""
    near = nearest_zone(lat, lon, zones) if zones else None
    dist = haversine_km(lat, lon, near.lat, near.lon) if near else float("inf")
    if near and dist <= AUTO_ZONE_KM:
        return near
    name = clean_text(place)[:48].strip(" ,.-") or f"Area near {lat:.3f}, {lon:.3f}"
    z = Zone(id=new_id("za"), name=name, city=near.city if near and dist <= CITY_KM else "Other areas",
             lat=round(lat, 4), lon=round(lon, 4), radius_km=2.0, landmarks=[name], unsheltered_est=120,
             shelter_capacity=30, elderly_child_share=0.3,
             notes="Created from a report; estimates are placeholders until surveyed.")
    store.put("ZONE", z.id, z.model_dump())
    zones.append(z)
    return z


@router.post("", status_code=201)
def create(body: NeedCreate, store: Store = Depends(store_dep)):
    zones = repo.zones(store)
    zone = zone_for(store, zones, body.lat, body.lon, body.location_text)
    if body.duplicate_of and not repo.need(store, body.duplicate_of):
        raise not_found("Duplicate target")
    merged: dict[str, int] = {}
    for it in body.items:
        merged[it.item] = merged.get(it.item, 0) + it.qty
    n = Need(
        id=new_id("n"), created_at=utcnow(), lat=body.lat, lon=body.lon, zone_id=zone.id,
        location_text=clean_text(body.location_text), people_count=body.people_count,
        children_count=min(body.children_count, body.people_count),
        elderly_count=min(body.elderly_count, body.people_count),
        items=[NeedItem(item=k, qty=v) for k, v in merged.items()], urgency=body.urgency,
        notes=clean_text(body.notes), raw_text=clean_text(body.raw_text), language=body.language,
        source=body.source, reporter_contact_masked=mask_contact(body.reporter_contact),
        duplicate_of=body.duplicate_of, safety_flags=[f[:40] for f in body.safety_flags][:6],
    )
    n.priority = priority(n, wvi_by_zone(store).get(zone.id, 50), utcnow())
    repo.save_need(store, n)
    return view(n, {z.id: z.name for z in zones}, coordinator=False)


@router.get("")
def list_needs(status: str | None = None, store: Store = Depends(store_dep),
               x_coordinator_key: str | None = Header(None)):
    wanted = set(status.split(",")) if status else None
    names = {z.id: z.name for z in repo.zones(store)}
    coord = is_coordinator(x_coordinator_key)
    out = sorted(repo.needs(store, wanted), key=lambda n: (-n.priority, n.created_at))
    return [view(n, names, coord) for n in out]


@router.get("/{need_id}")
def get_need(need_id: str, store: Store = Depends(store_dep), x_coordinator_key: str | None = Header(None)):
    n = repo.need(store, need_id)
    if not n:
        raise not_found("Need")
    return view(n, {z.id: z.name for z in repo.zones(store)}, is_coordinator(x_coordinator_key))


@router.post("/{need_id}/merge-into/{target_id}")
def merge(need_id: str, target_id: str, store: Store = Depends(store_dep)):
    """Fold a duplicate report into the existing need. Counts take the larger value per item so
    the same group reported twice is not double counted."""
    src, dst = repo.need(store, need_id), repo.need(store, target_id)
    if not src or not dst:
        raise not_found("Need")
    if src.id == dst.id or src.status == "cancelled" or dst.status in ("fulfilled", "cancelled"):
        raise ApiError(409, "cannot_merge", "These requests cannot be merged")
    by_item = {i.item: i for i in dst.items}
    for it in src.items:
        if it.item in by_item:
            by_item[it.item].qty = max(by_item[it.item].qty, it.qty)
        else:
            dst.items.append(NeedItem(item=it.item, qty=it.qty))
    dst.people_count = max(dst.people_count, src.people_count)
    dst.children_count = max(dst.children_count, src.children_count)
    dst.elderly_count = max(dst.elderly_count, src.elderly_count)
    dst.safety_flags = sorted(set(dst.safety_flags) | set(src.safety_flags))
    if src.notes:
        dst.notes = f"{dst.notes} | Update: {src.notes}"[:500]
    if ["critical", "high", "medium", "low"].index(src.urgency) < ["critical", "high", "medium", "low"].index(dst.urgency):
        dst.urgency = src.urgency
    if dst.status == "fulfilled":
        dst.status = "partially_fulfilled"
    dst.priority = priority(dst, wvi_by_zone(store).get(dst.zone_id, 50), utcnow())
    src.status, src.duplicate_of = "cancelled", dst.id
    repo.save_need(store, dst)
    repo.save_need(store, src)
    names = {z.id: z.name for z in repo.zones(store)}
    return view(dst, names, coordinator=False)


@router.patch("/{need_id}", dependencies=[Depends(require_coordinator)])
def patch(need_id: str, body: NeedPatch, clear_duplicate: bool = False, store: Store = Depends(store_dep)):
    n = repo.need(store, need_id)
    if not n:
        raise not_found("Need")
    if body.urgency:
        n.urgency = body.urgency
    if body.items is not None:
        done = {i.item: i.qty_fulfilled for i in n.items}
        n.items = [NeedItem(item=i.item, qty=i.qty, qty_fulfilled=min(done.get(i.item, 0), i.qty)) for i in body.items]
    if body.notes is not None:
        n.notes = clean_text(body.notes)
    if body.status:
        if body.status == "open" and n.status != "cancelled":
            raise ApiError(409, "bad_status", "Only cancelled requests can be reopened")
        n.status = body.status
    if clear_duplicate:
        n.duplicate_of = None
    n.priority = priority(n, wvi_by_zone(store).get(n.zone_id, 50), utcnow())
    repo.save_need(store, n)
    return view(n, {z.id: z.name for z in repo.zones(store)}, coordinator=True)
