from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.catalog import ITEMS, VEHICLES

Urgency = Literal["critical", "high", "medium", "low"]


def new_id(prefix: str = "") -> str:
    return prefix + uuid.uuid4().hex[:10]


def utcnow() -> datetime:
    return datetime.now(UTC)


class ItemQty(BaseModel):
    item: str
    qty: int = Field(ge=1, le=10000)

    @field_validator("item")
    @classmethod
    def known_item(cls, v: str) -> str:
        if v not in ITEMS:
            raise ValueError(f"unknown item '{v}'")
        return v


class NeedItem(ItemQty):
    qty_fulfilled: int = 0


class LotRef(BaseModel):
    lot_id: str
    pledge_id: str
    qty: int


class AllocItem(BaseModel):
    item: str
    qty: int
    lots: list[LotRef] = []
    delivered: int = 0


class Zone(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    radius_km: float
    city: str = ""
    landmarks: list[str]
    unsheltered_est: int
    shelter_capacity: int
    elderly_child_share: float
    notes: str = ""


class Hub(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    address: str
    open_hours: str
    city: str = ""


class StockLot(BaseModel):
    id: str
    hub_id: str
    item: str
    qty_remaining: int
    pledge_id: str
    received_at: datetime
    version: int = 0


class Need(BaseModel):
    id: str
    created_at: datetime
    lat: float
    lon: float
    zone_id: str
    location_text: str = ""
    people_count: int = 1
    children_count: int = 0
    elderly_count: int = 0
    items: list[NeedItem]
    urgency: Urgency
    notes: str = ""
    raw_text: str = ""
    language: str = "en"
    source: Literal["text", "voice", "seed"] = "text"
    reporter_contact_masked: str | None = None
    status: Literal["open", "assigned", "partially_fulfilled", "fulfilled", "cancelled"] = "open"
    priority: float = 0.0
    duplicate_of: str | None = None
    safety_flags: list[str] = []
    version: int = 0

    def remaining(self) -> dict[str, int]:
        return {i.item: i.qty - i.qty_fulfilled for i in self.items if i.qty > i.qty_fulfilled}


class Pledge(BaseModel):
    id: str
    created_at: datetime
    donor_display_name: str
    donor_email: str | None = None
    hub_id: str
    items: list[ItemQty]
    status: Literal["pledged", "received", "partially_distributed", "distributed"] = "pledged"
    version: int = 0


class Volunteer(BaseModel):
    id: str
    name: str
    email: str | None = None
    lat: float
    lon: float
    vehicle: str
    available_from: str = "19:00"
    available_to: str = "23:30"
    languages: list[str] = ["hi", "en"]
    active: bool = True

    def public(self) -> dict:
        return self.model_dump(mode="json", exclude={"email"})


class Stop(BaseModel):
    id: str
    seq: int
    need_id: str
    lat: float
    lon: float
    label: str
    zone_id: str
    people_count: int = 0
    items: list[AllocItem]
    status: Literal["pending", "delivered", "skipped"] = "pending"
    delivered_at: datetime | None = None
    photo_key: str | None = None
    note: str = ""


class Mission(BaseModel):
    id: str
    created_at: datetime
    volunteer_id: str
    volunteer_name: str
    vehicle: str
    hub_id: str
    hub_name: str
    hub_lat: float
    hub_lon: float
    status: Literal["proposed", "assigned", "accepted", "in_progress", "completed"] = "proposed"
    load: list[AllocItem]
    stops: list[Stop]
    total_km: float
    est_minutes: int
    volume_used: float
    capacity: float
    version: int = 0


class LedgerEvent(BaseModel):
    id: str
    pledge_id: str
    t: datetime
    kind: Literal["pledged", "received", "allocated", "delivered", "returned"]
    item: str
    qty: int
    zone_name: str | None = None
    hub_name: str | None = None
    mission_id: str | None = None


# ---------- request bodies ----------

class ParseRequest(BaseModel):
    text: str = Field(min_length=3, max_length=1000)
    source: Literal["text", "voice"] = "text"


class DuplicateCheck(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    items: list[ItemQty] = []
    people_count: int = Field(1, ge=0, le=500)


class NeedCreate(BaseModel):
    lat: float = Field(ge=6.0, le=37.6, description="within India")
    lon: float = Field(ge=68.0, le=97.5, description="within India")
    location_text: str = Field("", max_length=200)
    people_count: int = Field(ge=1, le=500)
    children_count: int = Field(0, ge=0, le=500)
    elderly_count: int = Field(0, ge=0, le=500)
    items: list[ItemQty] = Field(min_length=1, max_length=8)
    urgency: Urgency
    notes: str = Field("", max_length=500)
    raw_text: str = Field("", max_length=1000)
    language: str = Field("en", max_length=10)
    source: Literal["text", "voice"] = "text"
    reporter_contact: str | None = Field(None, max_length=20)
    duplicate_of: str | None = None
    safety_flags: list[str] = []


class NeedPatch(BaseModel):
    urgency: Urgency | None = None
    items: list[ItemQty] | None = None
    status: Literal["cancelled", "open"] | None = None
    notes: str | None = Field(None, max_length=500)


class PledgeCreate(BaseModel):
    donor_display_name: str = Field(min_length=1, max_length=60)
    donor_email: EmailStr | None = None
    hub_id: str
    items: list[ItemQty] = Field(min_length=1, max_length=8)


class VolunteerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: EmailStr | None = None
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    vehicle: str
    available_from: str = Field("19:00", pattern=r"^\d{2}:\d{2}$")
    available_to: str = Field("23:30", pattern=r"^\d{2}:\d{2}$")
    languages: list[str] = ["hi", "en"]

    @field_validator("vehicle")
    @classmethod
    def known_vehicle(cls, v: str) -> str:
        if v not in VEHICLES:
            raise ValueError(f"unknown vehicle '{v}'")
        return v


class AllocationRun(BaseModel):
    dry_run: bool = True


class DeliverBody(BaseModel):
    delivered: list[ItemQty] = []
    note: str = Field("", max_length=300)
    photo_key: str | None = Field(None, max_length=200)
    skipped: bool = False


class PresignBody(BaseModel):
    content_type: Literal["image/jpeg", "image/png", "image/webp"]
