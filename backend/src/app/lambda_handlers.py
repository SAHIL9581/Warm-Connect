import asyncio
import logging

from mangum import Mangum

from app.engine.nightwatch import run_nightwatch
from app.main import app
from app.store import get_store

log = logging.getLogger("warmconnect.lambda")

api_handler = Mangum(app, lifespan="off")


def nightwatch_handler(event, context):
    """EventBridge Scheduler: 18:00 Asia/Kolkata daily."""
    summary = asyncio.run(run_nightwatch(get_store(), notify=True))
    log.info("night watch summary: %s", summary)
    return summary
