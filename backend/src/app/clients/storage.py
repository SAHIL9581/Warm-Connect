"""Delivery proof photos: S3 presigned URLs on AWS, local folder otherwise (plan §12.4)."""

from __future__ import annotations

import re
import uuid
from datetime import date

from app.config import get_settings

EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
MAX_BYTES = 5 * 1024 * 1024
KEY_RE = re.compile(r"^proofs/\d{4}-\d{2}-\d{2}/[0-9a-f]{32}\.(jpg|png|webp)$")


def new_key(content_type: str) -> str:
    return f"proofs/{date.today().isoformat()}/{uuid.uuid4().hex}.{EXT[content_type]}"


def valid_key(key: str) -> bool:
    return bool(KEY_RE.match(key))


def presign_put(content_type: str) -> dict:
    s = get_settings()
    key = new_key(content_type)
    if s.bucket_name:
        import boto3

        url = boto3.client("s3").generate_presigned_url(
            "put_object", Params={"Bucket": s.bucket_name, "Key": key, "ContentType": content_type}, ExpiresIn=300)
        return {"url": url, "key": key, "method": "PUT", "storage": "s3"}
    return {"url": f"/api/uploads/local/{key}", "key": key, "method": "PUT", "storage": "local"}


def presign_get(key: str) -> str:
    s = get_settings()
    if s.bucket_name:
        import boto3

        return boto3.client("s3").generate_presigned_url(
            "get_object", Params={"Bucket": s.bucket_name, "Key": key}, ExpiresIn=300)
    return f"/api/uploads/local/{key}"
