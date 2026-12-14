"""Device key lifecycle endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from pydantic import ValidationError

from ..deps import get_settings, signed_device_auth, signed_json_body
from ...config import Settings
from ...db.database import get_db
from ...models import (
    ActivateKeyRequest,
    GenerateKeyRequest,
    GenerateKeyResponse,
    KeyStatusResponse,
    RefreshKeyRequest,
    RefreshKeyResponse,
    RefreshMode,
    RevokeKeyRequest,
    RevokeKeyResponse,
    VerifyKeyRequest,
    VerifyKeyResponse,
)
from ...services.key_service import KeyService, KeySnapshot
from ...security.rate_limit import RateLimiter
from ...security.request_auth import DeviceAuthContext

router = APIRouter(prefix="/api/key", tags=["Key"])


def _rate_limit(request: Request, session, settings: Settings, auth: DeviceAuthContext, scope: str, limit: int) -> None:
    RateLimiter(session, settings).consume(
        scope,
        str(auth.device.id),
        limit,
        60,
    )


def _parse(payload: dict, model: type) -> object:
    try:
        return model.model_validate(payload)
    except ValidationError as exc:
        raise _invalid(exc) from exc


def _invalid(exc: ValidationError):
    from ...errors import ApiError

    return ApiError("INVALID_REQUEST", detail="Request validation failed")


def _snapshot_to_response(snapshot: KeySnapshot) -> KeyStatusResponse:
    return KeyStatusResponse(
        key_id=snapshot.key_id,
        status=snapshot.status,
        key_prefix=snapshot.key_prefix,
        format=snapshot.key_format,
        activated_at=snapshot.activated_at,
        expires_at=snapshot.expires_at,
        remaining_seconds=snapshot.remaining_seconds,
        revoked_at=snapshot.revoked_at,
        revoked_reason=snapshot.revoked_reason,
        last_verified_at=snapshot.last_verified_at,
        verify_count=snapshot.verify_count,
    )


@router.post(
    "/generate",
    response_model=GenerateKeyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate and optionally activate a new key",
)
def generate_key(
    context: object = Depends(signed_json_body),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> GenerateKeyResponse:
    from datetime import datetime, timezone

    from ..deps import SignedPayloadContext

    ctx: SignedPayloadContext = context
    _rate_limit(request, session, settings, ctx.auth, "key.generate", settings.rate_limit_key_generates_per_device)
    payload = _parse(ctx.payload, GenerateKeyRequest)
    service = KeyService(session, settings)
    result = service.generate(
        ctx.auth.device,
        activate=payload.activate,
        ttl_hours=payload.ttl_hours,
        replace=payload.replace,
    )
    remaining = None
    if result.expires_at is not None:
        remaining = max(0, int((result.expires_at - datetime.now(timezone.utc)).total_seconds()))
    response = GenerateKeyResponse(
        key_id=result.key_id,
        status=result.status,
        key_prefix=result.prefix,
        format=f"{result.format.groups}x{result.format.chars_per_group}-crockford",
        activated_at=result.activated_at,
        expires_at=result.expires_at,
        remaining_seconds=remaining,
        revoked_at=None,
        revoked_reason=None,
        last_verified_at=None,
        verify_count=0,
        key=result.key,
    )
    return response


@router.post("/activate", response_model=KeyStatusResponse, summary="Activate a pending key")
def activate_key(
    context: object = Depends(signed_json_body),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> KeyStatusResponse:
    from ..deps import SignedPayloadContext

    ctx: SignedPayloadContext = context
    _rate_limit(request, session, settings, ctx.auth, "key.activate", settings.rate_limit_key_verifies_per_device)
    payload = _parse(ctx.payload, ActivateKeyRequest)
    service = KeyService(session, settings)
    snapshot = service.activate(ctx.auth.device, payload.key, ttl_hours=payload.ttl_hours)
    return _snapshot_to_response(snapshot)


@router.post("/verify", response_model=VerifyKeyResponse, summary="Verify a key for this device")
def verify_key(
    context: object = Depends(signed_json_body),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> VerifyKeyResponse:
    from ..deps import SignedPayloadContext

    ctx: SignedPayloadContext = context
    _rate_limit(request, session, settings, ctx.auth, "key.verify", settings.rate_limit_key_verifies_per_device)
    payload = _parse(ctx.payload, VerifyKeyRequest)
    service = KeyService(session, settings)
    outcome = service.verify(ctx.auth.device, payload.key)
    if outcome.valid and outcome.key is not None:
        snapshot = service.status(ctx.auth.device, key_id=outcome.key.id)
        return VerifyKeyResponse(
            valid=True,
            reason=None,
            key_id=outcome.key.id,
            status=snapshot.status,
            expires_at=snapshot.expires_at,
            remaining_seconds=snapshot.remaining_seconds,
            key_prefix=snapshot.key_prefix,
        )
    return VerifyKeyResponse(valid=False, reason=outcome.reason or "invalid")


@router.post("/refresh", response_model=RefreshKeyResponse, summary="Extend or rotate a key")
def refresh_key(
    context: object = Depends(signed_json_body),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RefreshKeyResponse:
    from ..deps import SignedPayloadContext

    ctx: SignedPayloadContext = context
    _rate_limit(request, session, settings, ctx.auth, "key.refresh", settings.rate_limit_key_generates_per_device)
    payload = _parse(ctx.payload, RefreshKeyRequest)
    service = KeyService(session, settings)
    outcome = service.refresh(
        ctx.auth.device,
        key_id=payload.key_id,
        key=payload.key,
        mode=payload.mode.value,
        ttl_hours=payload.ttl_hours,
    )
    return RefreshKeyResponse(
        key_id=outcome.key_id,
        mode=RefreshMode(outcome.mode),
        status=outcome.status,
        expires_at=outcome.expires_at,
        remaining_seconds=outcome.remaining_seconds,
        key=outcome.new_key,
        replaced_key_id=outcome.replaced_key_id,
    )


@router.post("/revoke", response_model=RevokeKeyResponse, summary="Revoke a key")
def revoke_key(
    context: object = Depends(signed_json_body),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RevokeKeyResponse:
    from ..deps import SignedPayloadContext

    ctx: SignedPayloadContext = context
    _rate_limit(request, session, settings, ctx.auth, "key.revoke", settings.rate_limit_key_verifies_per_device)
    payload = _parse(ctx.payload, RevokeKeyRequest)
    service = KeyService(session, settings)
    outcome = service.revoke(
        ctx.auth.device,
        key_id=payload.key_id,
        key=payload.key,
        reason=payload.reason,
    )
    return RevokeKeyResponse(key_id=outcome.key_id, revoked_at=outcome.revoked_at)


@router.get("/status", response_model=KeyStatusResponse, summary="Get key status")
def key_status(
    key_id: UUID | None = None,
    auth: DeviceAuthContext = Depends(signed_device_auth),
    request: Request = None,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> KeyStatusResponse:
    _rate_limit(request, session, settings, auth, "key.status", settings.rate_limit_key_verifies_per_device)
    service = KeyService(session, settings)
    snapshot = service.status(auth.device, key_id=key_id)
    return _snapshot_to_response(snapshot)
