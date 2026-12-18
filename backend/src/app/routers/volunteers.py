from fastapi import APIRouter, Depends

from app import repo
from app.clients.notifier import get_notifier
from app.deps import not_found, store_dep
from app.models import Volunteer, VolunteerCreate, new_id
from app.store import Store

router = APIRouter(prefix="/api/volunteers")


@router.post("", status_code=201)
def sign_up(body: VolunteerCreate, store: Store = Depends(store_dep)):
    v = Volunteer(id=new_id("v"), **body.model_dump(exclude={"email"}),
                  email=str(body.email) if body.email else None)
    repo.save_volunteer(store, v)
    subscribed = False
    if v.email:
        get_notifier(store).subscribe(v.email, ["volunteer", f"volunteer:{v.id}"])
        subscribed = True
    return {**v.public(), "email_subscription_pending": subscribed}


@router.get("")
def list_volunteers(store: Store = Depends(store_dep)):
    return [v.public() for v in repo.volunteers(store)]


@router.get("/{vid}")
def get_volunteer(vid: str, store: Store = Depends(store_dep)):
    v = repo.volunteer(store, vid)
    if not v:
        raise not_found("Volunteer")
    return v.public()
