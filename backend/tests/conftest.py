import os

os.environ.update({"APP_ENV": "test", "GEMINI_API_KEY": "", "TABLE_NAME": "", "BUCKET_NAME": "",
                   "ALERTS_TOPIC_ARN": "", "COORDINATOR_KEY": "winter-demo"})

import pytest  # noqa: E402
import respx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from httpx import Response  # noqa: E402

from app.clients.openmeteo import URL  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.seed.loader import reset_demo  # noqa: E402
from app.store import MemoryStore, set_store  # noqa: E402

get_settings.cache_clear()
KEY = {"x-coordinator-key": "winter-demo"}


def meteo_payload(n: int, feels: float = 3.0) -> list[dict]:
    import time

    start = int(time.time()) // 3600 * 3600 - 6 * 3600
    times = [start + i * 3600 for i in range(48)]
    block = {"hourly": {"time": times, "apparent_temperature": [feels + (i % 5) for i in range(48)],
                        "temperature_2m": [feels + 3] * 48, "wind_speed_10m": [9.0] * 48,
                        "relative_humidity_2m": [80] * 48}}
    return [block for _ in range(n)]


def points(req) -> int:
    """How many locations the app asked Open-Meteo for (one per zone)."""
    return len(req.url.params["latitude"].split(","))


@pytest.fixture
def store():
    s = MemoryStore()
    reset_demo(s)
    set_store(s)
    yield s
    set_store(None)


@pytest.fixture
def meteo():
    with respx.mock(assert_all_called=False) as mock:
        route = mock.get(URL).mock(side_effect=lambda req: Response(200, json=meteo_payload(points(req))))
        yield route


@pytest.fixture
def client(store, meteo):
    from app.main import app

    return TestClient(app)
