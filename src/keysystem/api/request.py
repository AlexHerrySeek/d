"""Request helper functions."""

from __future__ import annotations

from typing import Optional

from fastapi import Request

from ..config import Settings


def client_ip(request: Request, settings: Settings) -> Optional[str]:
    if settings.trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            first = forwarded.split(",")[0].strip()
            if first:
                return first[:64]
    return request.client.host if request.client is not None else None
