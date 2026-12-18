"""Run Night Watch once by hand (the same code EventBridge Scheduler runs at 18:00 IST).

Usage (from backend/):  python scripts/run_nightwatch.py [--no-notify] [--hi]
Uses DynamoDB/SNS when TABLE_NAME/ALERTS_TOPIC_ARN are set, else the in-memory store and outbox.
"""

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from app.engine.nightwatch import run_nightwatch  # noqa: E402
from app.store import get_store  # noqa: E402

summary = asyncio.run(run_nightwatch(get_store(), notify="--no-notify" not in sys.argv,
                                     lang="hi" if "--hi" in sys.argv else "en"))
print(json.dumps(summary, indent=2, ensure_ascii=False, default=str))
