"""Single-table key/value store: MemoryStore for local dev and tests, DynamoStore on AWS.

Every item is (pk, sk) -> JSON payload. Payloads are stored as JSON strings in DynamoDB
so floats never hit Decimal conversion.
"""

from __future__ import annotations

import copy
import json
import threading
import time
from typing import Any

from app.config import get_settings


class ConflictError(Exception):
    """Optimistic version check failed: someone else changed the item first."""


def _now() -> int:
    return int(time.time())


class MemoryStore:
    kind = "memory"

    def __init__(self) -> None:
        self._data: dict[str, dict[str, tuple[dict, int | None]]] = {}
        self._lock = threading.RLock()

    def _alive(self, entry: tuple[dict, int | None]) -> bool:
        return entry[1] is None or entry[1] > _now()

    def get(self, pk: str, sk: str) -> dict | None:
        with self._lock:
            entry = self._data.get(pk, {}).get(sk)
            return copy.deepcopy(entry[0]) if entry and self._alive(entry) else None

    def put(self, pk: str, sk: str, data: dict, ttl: int | None = None, expect_version: int | None = None):
        with self._lock:
            if expect_version is not None:
                cur = self._data.get(pk, {}).get(sk)
                if cur and cur[0].get("version", 0) != expect_version:
                    raise ConflictError(f"{pk}/{sk} changed")
            self._data.setdefault(pk, {})[sk] = (copy.deepcopy(data), ttl)

    def query(self, pk: str, prefix: str = "", limit: int | None = None, reverse: bool = False) -> list[dict]:
        with self._lock:
            part = self._data.get(pk, {})
            keys = sorted((k for k in part if k.startswith(prefix)), reverse=reverse)
            out = [copy.deepcopy(part[k][0]) for k in keys if self._alive(part[k])]
            return out[:limit] if limit else out

    def delete(self, pk: str, sk: str) -> None:
        with self._lock:
            self._data.get(pk, {}).pop(sk, None)

    def transact_put(self, items: list[tuple[str, str, dict]]) -> None:
        with self._lock:
            for pk, sk, data in items:
                self.put(pk, sk, data)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


class DynamoStore:
    kind = "dynamodb"

    def __init__(self, table_name: str) -> None:
        import boto3

        self.table = boto3.resource("dynamodb").Table(table_name)

    def get(self, pk: str, sk: str) -> dict | None:
        item = self.table.get_item(Key={"pk": pk, "sk": sk}).get("Item")
        if not item or ("ttl" in item and int(item["ttl"]) <= _now()):
            return None
        return json.loads(item["data"])

    def put(self, pk: str, sk: str, data: dict, ttl: int | None = None, expect_version: int | None = None):
        from botocore.exceptions import ClientError

        item: dict[str, Any] = {"pk": pk, "sk": sk, "data": json.dumps(data), "version": data.get("version", 0)}
        if ttl:
            item["ttl"] = ttl
        kwargs: dict[str, Any] = {"Item": item}
        if expect_version is not None:
            kwargs["ConditionExpression"] = "attribute_not_exists(pk) OR version = :v"
            kwargs["ExpressionAttributeValues"] = {":v": expect_version}
        try:
            self.table.put_item(**kwargs)
        except ClientError as e:
            if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError(f"{pk}/{sk} changed") from e
            raise

    def query(self, pk: str, prefix: str = "", limit: int | None = None, reverse: bool = False) -> list[dict]:
        from boto3.dynamodb.conditions import Key

        cond = Key("pk").eq(pk) & Key("sk").begins_with(prefix) if prefix else Key("pk").eq(pk)
        kwargs: dict[str, Any] = {"KeyConditionExpression": cond, "ScanIndexForward": not reverse}
        out: list[dict] = []
        while True:
            resp = self.table.query(**kwargs)
            now = _now()
            out += [json.loads(i["data"]) for i in resp["Items"] if "ttl" not in i or int(i["ttl"]) > now]
            if (limit and len(out) >= limit) or "LastEvaluatedKey" not in resp:
                break
            kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
        return out[:limit] if limit else out

    def delete(self, pk: str, sk: str) -> None:
        self.table.delete_item(Key={"pk": pk, "sk": sk})

    def transact_put(self, items: list[tuple[str, str, dict]]) -> None:
        # shortcut: batch write is not atomic; fine for coordinator-driven low-volume writes,
        # switch to transact_write_items chunks if concurrent coordinators become a thing.
        with self.table.batch_writer(overwrite_by_pkeys=["pk", "sk"]) as bw:
            for pk, sk, data in items:
                bw.put_item(Item={"pk": pk, "sk": sk, "data": json.dumps(data), "version": data.get("version", 0)})

    def clear(self) -> None:
        kwargs: dict[str, Any] = {"ProjectionExpression": "pk, sk"}
        with self.table.batch_writer() as bw:
            while True:
                resp = self.table.scan(**kwargs)
                for i in resp["Items"]:
                    bw.delete_item(Key={"pk": i["pk"], "sk": i["sk"]})
                if "LastEvaluatedKey" not in resp:
                    break
                kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


Store = MemoryStore | DynamoStore
_store: Store | None = None
_seed_checked = False


def get_store() -> Store:
    """Singleton store; auto-loads the demo seed the first time an empty store is seen."""
    global _store, _seed_checked
    if _store is None:
        s = get_settings()
        _store = DynamoStore(s.table_name) if s.is_aws else MemoryStore()
    if not _seed_checked:
        from app.seed.loader import ensure_seeded

        ensure_seeded(_store)
        _seed_checked = True
    return _store


def set_store(store: Store | None) -> None:
    """Test hook."""
    global _store, _seed_checked
    _store, _seed_checked = store, False
