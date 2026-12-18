"""Thin Gemini wrapper: structured JSON output, 20 s timeout, one retry, store cache.
Returns None on any failure so callers fall back to rules."""

from __future__ import annotations

import hashlib
import json
import logging
import time

from pydantic import BaseModel

from app.config import get_settings
from app.store import Store

log = logging.getLogger(__name__)
CACHE_TTL = 6 * 3600
_client = None


def configured() -> bool:
    return bool(get_settings().gemini_api_key)


def _get_client():
    global _client
    if _client is None:
        from google import genai
        from google.genai import types

        _client = genai.Client(api_key=get_settings().gemini_api_key,
                               http_options=types.HttpOptions(timeout=20_000))
    return _client


async def generate[T: BaseModel](system: str, prompt: str, schema: type[T], temperature: float,
                                 store: Store | None = None) -> T | None:
    if not configured():
        return None
    from google.genai import types

    model = get_settings().gemini_model
    key = hashlib.sha256(f"{model}\n{system}\n{prompt}".encode()).hexdigest()
    if store and (hit := store.get("AI", key)):
        return schema.model_validate(hit)

    config = types.GenerateContentConfig(
        system_instruction=system,
        response_mime_type="application/json",
        response_schema=schema,
        temperature=temperature,
    )
    if "flash" in model and "2.5" in model:  # thinking off: keeps parse well under the 8 s target
        config.thinking_config = types.ThinkingConfig(thinking_budget=0)
    for attempt in range(2):
        try:
            resp = await _get_client().aio.models.generate_content(model=model, contents=prompt, config=config)
            parsed = resp.parsed if isinstance(resp.parsed, schema) else schema.model_validate_json(resp.text)
            if store:
                store.put("AI", key, json.loads(parsed.model_dump_json()), ttl=int(time.time()) + CACHE_TTL)
            return parsed
        except Exception as e:  # SDK, network, quota or validation: retry once then fall back
            log.warning("gemini attempt %d failed: %s", attempt + 1, e)
    return None
