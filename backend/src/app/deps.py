import hmac

from fastapi import Header

from app.config import get_settings
from app.store import Store, get_store


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def store_dep() -> Store:
    return get_store()


def is_coordinator(key: str | None) -> bool:
    return bool(key) and hmac.compare_digest(key, get_settings().coordinator_key)


def require_coordinator(x_coordinator_key: str | None = Header(None)) -> None:
    """Demo guard for privileged writes, not real auth (see README)."""
    if not is_coordinator(x_coordinator_key):
        raise ApiError(401, "coordinator_key_required", "This action needs the coordinator key.")


def not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"{what} not found")
