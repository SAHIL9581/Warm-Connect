"""Reset the deployed DynamoDB table to the Delhi demo seed.

Usage (from backend/):  TABLE_NAME=<stack output> python scripts/seed_remote.py
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

if not os.getenv("TABLE_NAME"):
    sys.exit("Set TABLE_NAME (from the sam deploy outputs) first.")

from app.seed.loader import reset_demo  # noqa: E402
from app.store import get_store  # noqa: E402

print(reset_demo(get_store()))
