"""FastAPI dependency injection for authentication and signed request bodies."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from fastapi import Depends, Header, Request

from ..config import Settings
from ..errors import ApiError
from ..security.request_auth import (
    DeviceAuthContext,
    authenticate_device_token,
    verify_request_signature,
)
from ..db.database import get_db


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


@dataclass(frozen=True)
class SignedPayloadContext:
    auth: DeviceAuthContext
    payload: dict[str, Any]


def _bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise ApiError("UNAUTHORIZED", detail="Device token is required")
    scheme, _, value = authorization.partition(" ")
    if scheme.lower() != "bearer" or not value:
        raise ApiError("UNAUTHORIZED", detail="Authorization must use the Bearer scheme")
    return value


async def get_device_auth(
    request: Request,
    authorization: str | None = Header(default=None),
    session=Depends(get_db),
) -> DeviceAuthContext:
    token = _bearer_token(authorization)
    return authenticate_device_token(session, token)


async def signed_device_auth(
    request: Request,
    auth: DeviceAuthContext = Depends(get_device_auth),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DeviceAuthContext:
    """Authenticate the bearer token and verify a request with no body."""

    await verify_request_signature(session, request, auth.credential, settings)
    return auth


async def signed_json_body(
    request: Request,
    auth: DeviceAuthContext = Depends(get_device_auth),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SignedPayloadContext:
    """Read the raw JSON body, verify its signature, then parse it.

    The raw bytes are hashed before parsing.  The client must sign exactly the
    bytes it sends; JSON whitespace and key order are therefore significant.
    """

    raw = await request.body()
    await verify_request_signature(session, request, auth.credential, settings, body=raw)
    if not raw:
        raise ApiError("INVALID_REQUEST", detail="JSON body is required")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiError("INVALID_REQUEST", detail="Body is not valid JSON") from exc
    if not isinstance(payload, dict):
        raise ApiError("INVALID_REQUEST", detail="JSON body must be an object")
    return SignedPayloadContext(auth=auth, payload=payload)


def require_admin_token(authorization: str | None = Header(default=None)) -> str:
    if not authorization:
        raise ApiError("UNAUTHORIZED", detail="Administrator token is required")
    scheme, _, value = authorization.partition(" ")
    if scheme.lower() != "bearer" or not value:
        raise ApiError("UNAUTHORIZED", detail="Administrator authorization must use the Bearer scheme")
    return value


def get_admin(request: Request, token: str = Depends(require_admin_token), session=Depends(get_db)) -> Any:
    from ..services.admin_service import AdminService

    service = AdminService(session, request.app.state.settings)
    return service.authenticate(token)
