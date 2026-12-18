ITEMS: dict[str, dict] = {
    "blanket": {"label_en": "Blanket", "label_hi": "कंबल", "volume": 2.0},
    "quilt": {"label_en": "Quilt (razai)", "label_hi": "रज़ाई", "volume": 3.0},
    "jacket": {"label_en": "Jacket or sweater", "label_hi": "जैकेट-स्वेटर", "volume": 1.0},
    "thermal": {"label_en": "Thermal wear", "label_hi": "थर्मल", "volume": 0.5},
    "warm_kit": {"label_en": "Cap + socks + gloves kit", "label_hi": "टोपी-मोज़े-दस्ताने", "volume": 0.5},
    "child_kit": {"label_en": "Child winter kit", "label_hi": "बच्चों की किट", "volume": 1.0},
    "hot_meal": {"label_en": "Hot meal packet", "label_hi": "गरम खाना", "volume": 0.5},
    "tarpaulin": {"label_en": "Tarpaulin", "label_hi": "तिरपाल", "volume": 2.0},
}

VEHICLES: dict[str, dict] = {
    "bike": {"capacity": 10, "speed_kmh": 20},
    "auto": {"capacity": 30, "speed_kmh": 18},
    "car": {"capacity": 40, "speed_kmh": 22},
    "van": {"capacity": 120, "speed_kmh": 18},
}

URGENCIES = ("critical", "high", "medium", "low")


def volume(items) -> float:
    """Total volume units for a list of {item, qty} (dicts or models)."""
    total = 0.0
    for it in items:
        item, qty = (it["item"], it["qty"]) if isinstance(it, dict) else (it.item, it.qty)
        total += ITEMS[item]["volume"] * qty
    return total


def label(item: str, qty: int | None = None) -> str:
    name = ITEMS[item]["label_en"].split(" (")[0].lower()
    if qty is None:
        return name
    plural = {"blanket": "blankets", "quilt": "quilts", "jacket": "jackets", "thermal": "thermals",
              "warm_kit": "warm kits", "child_kit": "child kits", "hot_meal": "hot meals",
              "tarpaulin": "tarpaulins"}
    return f"{qty} {plural[item] if qty != 1 else name}"
