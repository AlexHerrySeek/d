"""Transactional fixed-window rate limiting backed by PostgreSQL.

A Redis implementation can be added behind the same interface for high-volume
deployments.  Keeping the default in PostgreSQL means the security control works
with the same database transaction as the request and survives process restarts.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import text

from ..errors import ApiError


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    remaining: int
    limit: int
    retry_after: Optional[int] = None
    window_start: Optional[datetime] = None


class RateLimiter:
    def __init__(self, session, settings) -> None:
        self.session = session
        self.settings = settings

    def consume(
        self,
        scope: str,
        bucket_key: str,
        limit: int,
        window_seconds: int = 60,
    ) -> RateLimitDecision:
        if limit <= 0:
            raise ApiError("INTERNAL_ERROR", detail="invalid rate limit")
        now = datetime.now(timezone.utc)
        window_start = datetime.fromtimestamp(
            int(now.timestamp()) // max(1, window_seconds) * max(1, window_seconds),
            tz=timezone.utc,
        )
        row = self.session.execute(
            text(
                """
                INSERT INTO rate_limit_buckets
                    (scope, bucket_key, window_start, request_count)
                VALUES (:scope, :bucket_key, :window_start, 1)
                ON CONFLICT (scope, bucket_key, window_start)
                DO UPDATE SET request_count =
                    rate_limit_buckets.request_count + EXCLUDED.request_count
                RETURNING request_count, window_start
                """
            ),
            {
                "scope": scope,
                "bucket_key": bucket_key,
                "window_start": window_start,
                "request_count": 1,
            },
        ).one()
        count = int(row.request_count)
        retry_after = max(
            0,
            int(
                math.ceil(
                    (window_start + timedelta(seconds=window_seconds) - now).total_seconds()
                )
            ),
        )
        if count > limit:
            raise ApiError(
                "RATE_LIMITED",
                headers={"Retry-After": str(max(1, retry_after))},
                extra={"retry_after": max(1, retry_after)},
            )
        return RateLimitDecision(
            allowed=True,
            remaining=max(0, limit - count),
            limit=limit,
            retry_after=None,
            window_start=window_start,
        )

    def purge_expired(self, older_than_seconds: int = 86_400) -> int:
        cutoff = datetime.now(timezone.utc) - timedelta(seconds=older_than_seconds)
        result = self.session.execute(
            text("DELETE FROM rate_limit_buckets WHERE window_start < :cutoff"),
            {"cutoff": cutoff},
        )
        return int(result.rowcount or 0)
