from collections import defaultdict

from fastapi import APIRouter, Depends, Header

from app import repo
from app.ai.service import mission_brief
from app.catalog import label
from app.clients import storage
from app.clients.notifier import get_notifier
from app.deps import ApiError, not_found, require_coordinator, store_dep
from app.engine.allocation import run_allocation, split_lots
from app.engine.ledger import LedgerError, complete, deliver
from app.models import AllocationRun, DeliverBody, Mission
from app.store import Store

router = APIRouter(prefix="/api")


def view(m: Mission) -> dict:
    d = m.model_dump(mode="json")
    for s in d["stops"]:
        s["photo_url"] = storage.presign_get(s["photo_key"]) if s.get("photo_key") else None
    return d


@router.post("/allocations/run")
def allocations_run(body: AllocationRun, store: Store = Depends(store_dep),
                    x_coordinator_key: str | None = Header(None)):
    if not body.dry_run:
        require_coordinator(x_coordinator_key)
    return run_allocation(store, dry_run=body.dry_run, notifier=get_notifier(store))


@router.get("/missions")
def list_missions(volunteer_id: str | None = None, status: str | None = None, store: Store = Depends(store_dep)):
    wanted = set(status.split(",")) if status else None
    return [view(m) for m in repo.missions(store)
            if (not volunteer_id or m.volunteer_id == volunteer_id) and (not wanted or m.status in wanted)]


def _get(store: Store, mid: str) -> Mission:
    m = repo.mission(store, mid)
    if not m:
        raise not_found("Mission")
    return m


@router.get("/missions/{mid}")
def get_mission(mid: str, store: Store = Depends(store_dep)):
    return view(_get(store, mid))


@router.post("/missions/{mid}/accept")
def accept(mid: str, store: Store = Depends(store_dep)):
    m = _get(store, mid)
    if m.status != "assigned":
        raise ApiError(409, "bad_status", f"Mission is {m.status}")
    m.status = "accepted"
    repo.save_mission(store, m, check=True)
    return view(m)


@router.post("/missions/{mid}/stops/{stop_id}/deliver")
def deliver_stop(mid: str, stop_id: str, body: DeliverBody, store: Store = Depends(store_dep)):
    if body.photo_key and not storage.valid_key(body.photo_key):
        raise ApiError(400, "bad_key", "Invalid photo key")
    try:
        m = deliver(store, mid, stop_id, body)
    except LedgerError as e:
        raise ApiError(e.status, e.code, e.message) from e
    stop = next(s for s in m.stops if s.id == stop_id)
    per_pledge: dict[str, list[str]] = defaultdict(list)
    for ai in stop.items:
        done, _ = split_lots(ai.lots, ai.delivered)
        for r in done:
            if r.pledge_id != "OPENING":
                per_pledge[r.pledge_id].append(label(ai.item, r.qty))
    n = get_notifier(store)
    zone = stop.label.split(" — ")[0]
    for pid, parts in per_pledge.items():
        n.publish(f"donor:{pid}", "WarmConnect: your donation reached someone tonight",
                  f"{', '.join(parts)} from your pledge were delivered near {zone}. "
                  f"Thank you for keeping someone warm.")
    return view(m)


@router.post("/missions/{mid}/complete")
def complete_mission(mid: str, store: Store = Depends(store_dep)):
    try:
        return view(complete(store, mid))
    except LedgerError as e:
        raise ApiError(e.status, e.code, e.message) from e


@router.get("/missions/{mid}/brief")
async def brief(mid: str, lang: str = "en", store: Store = Depends(store_dep)):
    return await mission_brief(store, _get(store, mid), "hi" if lang == "hi" else "en")
