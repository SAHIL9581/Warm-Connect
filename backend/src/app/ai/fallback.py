"""Rule-based fallbacks used when Gemini is not configured or fails (plan §10.6)."""

from __future__ import annotations

import re

from app.ai.schemas import ExtractedItem, MissionBrief, NeedExtraction, NightBrief, ZoneCall
from app.catalog import ITEMS, label
from app.geo import match_zone

NUM_WORDS = {
    "ek": 1, "do": 2, "teen": 3, "tin": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6,
    "chhah": 6, "che": 6, "chh": 6, "saat": 7, "sat": 7, "aath": 8, "ath": 8, "nau": 9, "das": 10,
    "बीस": 20, "पंद्रह": 15, "बारह": 12,
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "छे": 6, "सात": 7,
    "आठ": 8, "नौ": 9, "दस": 10,
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "twelve": 12, "fifteen": 15, "twenty": 20, "a": 1, "an": 1,
}
DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

ITEM_WORDS = {
    "blanket": ["kambal", "kammal", "kambel", "blanket", "कंबल", "कम्बल"],
    "quilt": ["razai", "rajai", "quilt", "रज़ाई", "रजाई"],
    "jacket": ["sweater", "swetar", "jacket", "jackets", "sweaters", "garam kapde", "jersey", "स्वेटर", "जैकेट",
               "गरम कपड़े"],
    "thermal": ["thermal", "thermals", "inner", "थर्मल", "इनर"],
    "warm_kit": ["topi", "moze", "moje", "dastane", "socks", "gloves", "cap", "टोपी", "मोज़े", "मोजे", "दस्ताने"],
    "child_kit": ["child kit", "baby kit"],
    "hot_meal": ["khana", "khaana", "food", "meal", "meals", "bhookh", "bhukh", "hungry", "eaten", "खाना", "भूख"],
    "tarpaulin": ["tirpal", "tarpal", "tarpaulin", "plastic sheet", "तिरपाल"],
}
PEOPLE_WORDS = ["log", "logon", "logo", "people", "persons", "person", "men", "women", "mazdoor", "workers",
                "labourers", "porters", "लोग", "लोगों", "मज़दूर", "मजदूर", "aadmi", "आदमी"]
CHILD_WORDS = ["bachche", "bachcha", "bacche", "baccha", "bachchi", "bacchi", "children", "child", "kids", "kid",
               "बच्चे", "बच्चा", "बच्ची", "बच्चों"]
INFANT_WORDS = ["baby", "infant", "newborn", "navjaat", "nawjaat", "नवजात", "शिशु", "chhota bachcha"]
ELDER_WORDS = ["buzurg", "budhe", "budhi", "boodhe", "elderly", "old man", "old woman", "old lady", "old people", "dadi", "dada", "nani", "nana",
               "बुजुर्ग", "बुज़ुर्ग", "बूढ़े", "बूढ़ी", "दादी", "दादा"]
SICK_WORDS = ["beemar", "bimar", "sick", "unwell", "kaanp", "kaamp", "kanp", "shivering", "bukhar", "fever",
              "बीमार", "काँप", "कांप", "बुखार", "thand lag"]
EMERGENCY_WORDS = ["behosh", "unresponsive", "unconscious", "not breathing", "saans", "confused", "बेहोश", "साँस",
                   "सांस", "emergency"]
OPEN_WORDS = ["khule", "khula", "open", "footpath", "flyover", "sadak", "road", "neeche", "niche", "so rahe",
              "sleeping", "nahi hai", "nahin", "without", "खुले", "फुटपाथ", "नीचे", "सड़क", "नहीं"]
LATER_WORDS = ["this week", "kal", "later", "next week", "agle hafte", "could use", "कल"]
HINGLISH_HINTS = ["hai", "hain", "ke", "ki", "log", "kambal", "nahi", "chahiye", "bachche", "paas", "neeche", "pe"]
FAMILY_WORDS = ["family", "parivar", "परिवार"]
ALL_CATEGORY_WORDS = PEOPLE_WORDS + CHILD_WORDS + ELDER_WORDS + [w for ws in ITEM_WORDS.values() for w in ws]
LOC_PATTERN = re.compile(
    r"((?:[\wऀ-ॿ]+\s){1,4}?(?:ke|ki|के|की)?\s?"
    r"(?:neeche|niche|paas|pass|bahar|peeche|saamne|नीचे|पास|बाहर|पीछे|सामने))"
    r"|((?:near|under|at|outside|behind)\s(?:the\s)?(?:[\wऀ-ॿ]+\s?){1,4})",
    re.IGNORECASE,
)


def _tokens(text: str) -> list[str]:
    return re.findall(r"[\wऀ-ॿ]+", text.lower().translate(DEVANAGARI_DIGITS))


def _num(tok: str) -> int | None:
    if tok.isdigit():
        return int(tok)
    return NUM_WORDS.get(tok)


def _has(text: str, words: list[str]) -> bool:
    low = text.lower()
    return any(re.search(rf"(?<![\wऀ-ॿ]){re.escape(w)}", low) for w in words)


def _is_word(t: str, words: list[str]) -> bool:
    return any(t == w or (len(w) > 3 and t.startswith(w)) for w in words if " " not in w)


def _count_before(toks: list[str], words: list[str]) -> int | None:
    """Largest number right before any of the words ("6 log"), or one filler word earlier
    ("11 mandi workers") unless that word is itself a category ("2 bachche kambal")."""
    best = None
    for i, t in enumerate(toks):
        if not _is_word(t, words):
            continue
        n = _num(toks[i - 1]) if i >= 1 else None
        if n is None and i >= 2 and not _is_word(toks[i - 1], ALL_CATEGORY_WORDS):
            n = _num(toks[i - 2])
        if n is not None:
            best = max(best or 0, n)
    return best


def parse_text(text: str, zones) -> NeedExtraction:
    low = text.lower()
    toks = _tokens(text)
    missing: list[str] = []
    flags: list[str] = []

    children = _count_before(toks, CHILD_WORDS) or (1 if _has(low, CHILD_WORDS) else 0)
    infant = _has(low, INFANT_WORDS)
    if infant:
        children = max(children, 1)
        flags.append("infant")
    elderly = _count_before(toks, ELDER_WORDS) or (1 if _has(low, ELDER_WORDS) else 0)
    people = _count_before(toks, PEOPLE_WORDS)
    if people is None:
        if _has(low, FAMILY_WORDS):
            people = 4
        else:
            # "9 people" may be phrased "around 11 mandi workers": take any leading number
            nums = [n for t in toks if t.isdigit() and 0 < (n := int(t)) <= 200]
            people = nums[0] if nums else None
    if people is None:
        people = max(1, children + elderly)
        if children + elderly == 0:
            missing.append("number of people")
    people = max(people, children + elderly)

    items: dict[str, int] = {}
    for item, words in ITEM_WORDS.items():
        if _has(low, words):
            q = _count_before(toks, words)
            items[item] = q if q else (children if item == "child_kit" else max(1, people // 4)
                                       if item == "tarpaulin" else people)
    if children:
        items.setdefault("child_kit", children)
    if not set(items) - {"child_kit", "hot_meal"}:
        items.setdefault("blanket", people)
        items.setdefault("warm_kit", people)
    items = {k: max(1, min(v, 200, 3 * max(people, 1))) for k, v in items.items() if v > 0}

    sick = _has(low, SICK_WORDS)
    emergency = _has(low, EMERGENCY_WORDS)
    if children:
        flags.append("children")
    if elderly:
        flags.append("elderly")
    if sick:
        flags.append("person unwell")
    if emergency:
        flags.append("medical emergency")
        urgency, reason = "critical", "Possible medical emergency: the reporter should call 112 now."
    elif infant or sick:
        urgency, reason = "critical", "An infant or unwell person is exposed to the cold tonight."
    elif _has(low, OPEN_WORDS):
        urgency, reason = "high", "People appear to be sleeping in the open without enough cover tonight."
    elif _has(low, LATER_WORDS):
        urgency, reason = "low", "General request without time pressure."
    else:
        urgency, reason = "medium", "Some cover may exist but it is not enough."

    zone = match_zone(text, zones)
    m = LOC_PATTERN.search(text)
    location_text = m.group(0).strip() if m else ""
    if not location_text and zone:
        location_text = next((a for a in [zone.name, *zone.landmarks] if a.lower() in low), zone.name)
    if not zone:
        missing.append("exact location")

    is_request = bool(_has(low, PEOPLE_WORDS + CHILD_WORDS + ELDER_WORDS + FAMILY_WORDS + INFANT_WORDS)
                      or any(_has(low, w) for w in ITEM_WORDS.values())
                      or _has(low, ["thand", "cold", "ठंड", "sardi", "सर्दी"]))
    if re.search(r"[ऀ-ॿ]", text):
        lang = "hi"
    elif sum(1 for t in toks if t in HINGLISH_HINTS) >= 2:
        lang = "hinglish"
    else:
        lang = "en"

    who = f"{people} {'person' if people == 1 else 'people'}"
    extra = []
    if children:
        extra.append(f"{children} {'child' if children == 1 else 'children'}")
    if elderly:
        extra.append(f"{elderly} elderly")
    if extra:
        who += " including " + " and ".join(extra)
    place = f" near {zone.name}" if zone else ""
    needs = ", ".join(label(k, v) for k, v in items.items())
    return NeedExtraction(
        is_relief_request=is_request,
        people_count=people if is_request else 0,
        children_count=children,
        elderly_count=elderly,
        items=[ExtractedItem(item=k, qty=v) for k, v in items.items()] if is_request else [],
        urgency=urgency,
        urgency_reason=reason,
        location_text=location_text[:200],
        landmark_guess=zone.name if zone else "",
        notes_en=f"{who}{place} need {needs}." if is_request else "Not recognised as a relief request.",
        language_detected=lang,
        missing_info=missing,
        safety_flags=flags,
        confidence=0.4,
    )


# ---------------- briefs ----------------

SAFETY = {
    "en": [
        "Go in pairs and carry a torch and ID.",
        "Ask consent before giving items and speak respectfully; never photograph faces.",
        "If someone is unresponsive or confused from cold, call 112 immediately.",
        "Warn against angithi or coal fires in closed spaces (carbon monoxide).",
    ],
    "hi": [
        "जोड़ी में जाएँ, टॉर्च और पहचान पत्र साथ रखें।",
        "सामान देने से पहले सहमति लें, सम्मान से बात करें; किसी का चेहरा फ़ोटो में न लें।",
        "अगर कोई ठंड से बेहोश या भ्रमित लगे तो तुरंत 112 पर कॉल करें।",
        "बंद जगह में अंगीठी या कोयला न जलाने की सलाह दें (कार्बन मोनोऑक्साइड)।",
    ],
}


def night_brief(ctx: dict, lang: str) -> NightBrief:
    zones = ctx["zones"]  # sorted by WVI desc
    top = zones[:5]
    coldest = min((z["feels"] for z in zones), default=6)
    surge = [z for z in zones if z["surge"]]
    calls = []
    for z in top:
        rec = [k for k, _ in sorted(z["open_items"].items(), key=lambda kv: -kv[1])][:3] or ["blanket", "warm_kit"]
        if lang == "hi":
            why = f"WVI {z['wvi']} ({z['level']}), आज रात {z['feels']:.0f} °C जैसा महसूस होगा; खुली माँगों में {z['open_people']} लोग।"
        else:
            why = f"WVI {z['wvi']} ({z['level']}), feels like {z['feels']:.0f} °C tonight; {z['open_people']} people in open requests."
        calls.append(ZoneCall(zone_id=z["id"], zone_name=z["name"], why=why, recommended_items=rec))
    warnings = []
    for item, demand in sorted(ctx["demand"].items(), key=lambda kv: -kv[1]):
        stock = ctx["stock"].get(item, 0)
        if demand and stock < 1.2 * demand:
            name = ITEMS[item]["label_hi" if lang == "hi" else "label_en"]
            warnings.append(f"{name}: {stock} in stock vs {demand} requested" if lang == "en"
                            else f"{name}: स्टॉक {stock}, माँग {demand}")
    vols = ctx["volunteers"]
    vcount = sum(vols.values())
    vtxt = ", ".join(f"{n} {v}" for v, n in vols.items())
    first = top[0] if top else None
    if lang == "hi":
        headline = (f"आज रात {coldest:.0f} °C तक जैसी ठंड: {len(surge)} ज़ोन में शीत लहर" if surge else
                    f"आज रात {coldest:.0f} °C तक जैसी ठंड: {len([z for z in zones if z['wvi'] >= 55])} ज़ोन उच्च जोखिम में")
        situation = (f"सबसे कमज़ोर ज़ोन {first['name']} (WVI {first['wvi']}) है। " if first else "") + \
            f"{ctx['open_needs']} खुली माँगें, कुल {ctx['open_people']} लोग इंतज़ार में हैं।"
        plan = f"{vcount} स्वयंसेवक उपलब्ध ({vtxt})। पहले {', '.join(z['name'] for z in top[:2])} के लिए 21:00 से पहले निकलें।"
    else:
        hot = len(surge) or len([z for z in zones if z["wvi"] >= 55])
        headline = (f"Down to {coldest:.0f} °C feels-like tonight: {hot} zones on cold-surge watch" if surge else
                    f"Down to {coldest:.0f} °C feels-like tonight: {hot} zones at high vulnerability")
        situation = (f"The most vulnerable zone is {first['name']} (WVI {first['wvi']}). " if first else "") + \
            f"{ctx['open_needs']} open requests cover {ctx['open_people']} people waiting for help."
        plan = (f"{vcount} volunteers available ({vtxt}). Dispatch first to "
                f"{' and '.join(z['name'] for z in top[:2])} before 21:00, using the nearest hub.")
    return NightBrief(headline=headline[:90], situation=situation, priority_zones=calls, stock_warnings=warnings,
                      volunteer_plan=plan, safety_reminders=SAFETY[lang], language=lang)


def mission_brief(m, lang: str) -> MissionBrief:
    first = m.volunteer_name.split()[0]
    pick = [label(a.item, a.qty) for a in m.load]
    stops = [f"{s.seq}. {s.label}: {s.people_count} people — " + ", ".join(label(a.item, a.qty) for a in s.items)
             for s in m.stops]
    if lang == "hi":
        return MissionBrief(
            greeting=f"नमस्ते {first}, आज रात की आपकी यात्रा तैयार है।",
            summary=f"{m.hub_name} से सामान लें। {len(m.stops)} पड़ाव, {m.total_km} किमी, लगभग {m.est_minutes} मिनट।",
            pickup_checklist=pick, stop_notes=stops, safety=SAFETY["hi"][:3], language="hi")
    return MissionBrief(
        greeting=f"Hi {first}, thank you for heading out tonight.",
        summary=f"Pick up at {m.hub_name}. {len(m.stops)} stop{"" if len(m.stops) == 1 else "s"}, {m.total_km} km, about {m.est_minutes} minutes.",
        pickup_checklist=pick, stop_notes=stops, safety=SAFETY["en"][:3], language="en")
