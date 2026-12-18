import math
import re

ROAD_FACTOR = 1.3
AUTO_ZONE_KM = 25.0      # a report farther than this from every zone starts a zone of its own
CITY_KM = 60.0           # ...which joins the nearest zone's city if one is this close
MAX_HUB_KM = 50.0        # stock is never sourced from a hub farther away than this
MAX_VOLUNTEER_KM = 40.0  # volunteers are only paired with hubs this close


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def road_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    return haversine_km(a[0], a[1], b[0], b[1]) * ROAD_FACTOR


def nearest_zone(lat: float, lon: float, zones):
    return min(zones, key=lambda z: haversine_km(lat, lon, z.lat, z.lon))


_STOP = {"ke", "ki", "ka", "ne", "near", "the", "neeche", "niche", "paas", "pass", "under", "at", "in",
         "se", "par", "pe", "me", "mein", "of", "and", "side", "road", "area", "flyover", "station",
         # generic place words: "Bhopal railway station" must not match "Old Delhi Railway Station"
         "railway", "rly", "stn", "bus", "stand", "adda", "hospital", "gate", "junction", "market", "metro",
         "platform", "sector", "number", "bahar", "old", "new", "main", "city", "isbt", "terminal"}


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[\wऀ-ॿ]+", text.lower()) if len(t) > 2 and t not in _STOP}


def match_zone(text: str, zones):
    """Case-insensitive alias match first, then best token overlap. Returns a zone or None."""
    low = text.lower()
    best, best_len = None, 0
    for z in zones:
        for alias in [z.name, *z.landmarks]:
            a = alias.lower()
            if a and a in low and len(a) > best_len:
                best, best_len = z, len(a)
    if best:
        return best
    toks = _tokens(text)
    if not toks:
        return None
    scored = []
    for z in zones:
        ztoks = set().union(*(_tokens(a) for a in [z.name, *z.landmarks]))
        scored.append((len(toks & ztoks), z))
    score, zone = max(scored, key=lambda s: s[0])
    return zone if score > 0 else None
