from fastapi import APIRouter, Depends

from app import repo
from app.clients.notifier import get_notifier
from app.deps import ApiError, not_found, require_coordinator, store_dep
from app.engine.ledger import LedgerError, pledge_view, receive_pledge
from app.models import LedgerEvent, Pledge, PledgeCreate, new_id, utcnow
from app.store import Store

router = APIRouter(prefix="/api/pledges")


@router.post("", status_code=201)
def create(body: PledgeCreate, store: Store = Depends(store_dep)):
    hub = repo.hub(store, body.hub_id)
    if not hub:
        raise not_found("Hub")
    merged: dict[str, int] = {}
    for it in body.items:
        merged[it.item] = merged.get(it.item, 0) + it.qty
    now = utcnow()
    p = Pledge(id=new_id("p"), created_at=now, donor_display_name=body.donor_display_name.strip() or "Anonymous",
               donor_email=str(body.donor_email) if body.donor_email else None, hub_id=hub.id,
               items=[{"item": k, "qty": v} for k, v in merged.items()])
    writes = [("PLEDGE", p.id, p.model_dump(mode="json"))]
    writes += [repo.ledger_item(LedgerEvent(id=new_id("E"), pledge_id=p.id, t=now, kind="pledged", item=i.item,
                                            qty=i.qty, hub_name=hub.name)) for i in p.items]
    store.transact_put(writes)
    if p.donor_email:  # delivery updates for this pledge only
        get_notifier(store).subscribe(p.donor_email, [f"donor:{p.id}"])
    return pledge_view(store, p.id)


@router.get("")
def list_pledges(store: Store = Depends(store_dep)):
    hubs = {h.id: h.name for h in repo.hubs(store)}
    out = sorted(repo.pledges(store), key=lambda p: p.created_at, reverse=True)
    return [{**p.model_dump(mode="json", exclude={"donor_email"}), "hub_name": hubs.get(p.hub_id)} for p in out]


@router.get("/{pledge_id}")
def get_pledge(pledge_id: str, store: Store = Depends(store_dep)):
    v = pledge_view(store, pledge_id)
    if not v:
        raise not_found("Pledge")
    return v


@router.post("/{pledge_id}/receive", dependencies=[Depends(require_coordinator)])
def receive(pledge_id: str, store: Store = Depends(store_dep)):
    try:
        receive_pledge(store, pledge_id)
    except LedgerError as e:
        raise ApiError(e.status, e.code, e.message) from e
    return pledge_view(store, pledge_id)
