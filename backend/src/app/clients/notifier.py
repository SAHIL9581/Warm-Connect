"""SNS email alerts on AWS; an in-store outbox locally (plan §12.3)."""

from __future__ import annotations

import json
import logging

from app.config import get_settings
from app.models import new_id, utcnow
from app.store import Store

log = logging.getLogger(__name__)


class OutboxNotifier:
    kind = "outbox"

    def __init__(self, store: Store):
        self.store = store

    def publish(self, audience: str, subject: str, message: str) -> None:
        t = utcnow().isoformat()
        self.store.put("OUTBOX", f"{t}#{new_id()}", {"t": t, "audience": audience, "subject": subject,
                                                       "message": message})
        log.info("outbox -> %s: %s", audience, subject)

    def subscribe(self, email: str, audiences: list[str]) -> str | None:
        log.info("outbox: would subscribe %s to %s", "<email>", audiences)
        return None


class SnsNotifier:
    kind = "sns"

    def __init__(self, topic_arn: str):
        import boto3

        self.sns, self.topic = boto3.client("sns"), topic_arn

    def publish(self, audience: str, subject: str, message: str) -> None:
        try:
            self.sns.publish(TopicArn=self.topic, Subject=subject[:99], Message=message,
                             MessageAttributes={"audience": {"DataType": "String", "StringValue": audience}})
        except Exception as e:  # alerts are best-effort; never fail the user's action
            log.error("sns publish failed: %s", e)

    def subscribe(self, email: str, audiences: list[str]) -> str | None:
        try:
            resp = self.sns.subscribe(TopicArn=self.topic, Protocol="email", Endpoint=email,
                                      Attributes={"FilterPolicy": json.dumps({"audience": audiences})},
                                      ReturnSubscriptionArn=True)
            return resp.get("SubscriptionArn")
        except Exception as e:
            log.error("sns subscribe failed: %s", e)
            return None


def get_notifier(store: Store):
    s = get_settings()
    return SnsNotifier(s.alerts_topic_arn) if s.alerts_topic_arn else OutboxNotifier(store)
