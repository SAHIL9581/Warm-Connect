"""Gemini structured-output schemas. Gemini schema rules: plain types, lists, nested models only;
no defaults, Optional, unions, dict or Literal. Enum-like strings are validated after parsing."""

from pydantic import BaseModel


class ExtractedItem(BaseModel):
    item: str
    qty: int


class NeedExtraction(BaseModel):
    is_relief_request: bool
    people_count: int
    children_count: int
    elderly_count: int
    items: list[ExtractedItem]
    urgency: str
    urgency_reason: str
    location_text: str
    landmark_guess: str
    notes_en: str
    language_detected: str
    missing_info: list[str]
    safety_flags: list[str]
    confidence: float


class ZoneCall(BaseModel):
    zone_id: str
    zone_name: str
    why: str
    recommended_items: list[str]


class NightBrief(BaseModel):
    headline: str
    situation: str
    priority_zones: list[ZoneCall]
    stock_warnings: list[str]
    volunteer_plan: str
    safety_reminders: list[str]
    language: str


class MissionBrief(BaseModel):
    greeting: str
    summary: str
    pickup_checklist: list[str]
    stop_notes: list[str]
    safety: list[str]
    language: str
