import os
from functools import lru_cache
from pathlib import Path

try:  # local dev only; Lambda gets real env vars
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
except ImportError:
    pass


class Settings:
    def __init__(self) -> None:
        self.app_env = os.getenv("APP_ENV", "local")
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self.coordinator_key = os.getenv("COORDINATOR_KEY", "winter-demo")
        self.coordinator_email = os.getenv("COORDINATOR_EMAIL", "").strip()
        self.table_name = os.getenv("TABLE_NAME", "").strip()
        self.bucket_name = os.getenv("BUCKET_NAME", "").strip()
        self.alerts_topic_arn = os.getenv("ALERTS_TOPIC_ARN", "").strip()
        self.allowed_origin = os.getenv("ALLOWED_ORIGIN", "*")
        self.uploads_dir = Path(os.getenv("UPLOADS_DIR", Path(__file__).resolve().parents[2] / ".uploads"))

    @property
    def is_aws(self) -> bool:
        return bool(self.table_name)

    @property
    def demo_mode(self) -> bool:
        return self.coordinator_key == "winter-demo"


@lru_cache
def get_settings() -> Settings:
    return Settings()
