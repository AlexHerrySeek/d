"""Administrator authentication and management endpoints."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status

from ..deps import get_admin, get_settings, require_admin_token
from ..request import client_ip
from ...config import Settings
from ...db.database import get_db
from ...models import (
    AdminAuditQuery,
    AdminLoginRequest,
    AdminDeviceRecord,
    AdminDeviceRevokeResponse,
    AdminKeyExtendRequest,
    AdminKeyFilter,
    AdminKeyRecord,
    AdminKeyRevokeRequest,
    AdminKeyRotateResponse,
    KeyState,
)
from ...services.admin_service import AdminService
from ...security.rate_limit import RateLimiter

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _rate_limit(request: Request, session, settings: Settings, limit: int) -> None:
    RateLimiter(session, settings).consume(
        "admin.ip", client_ip(request, settings) or "unknown", limit, 60
    )


def _service(session, settings: Settings) -> AdminService:
    return AdminService(session, settings)


@router.post("/login")
def admin_login(
    request: Request,
    payload: AdminLoginRequest,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    service = _service(session, settings)
    token = service.login(payload.username, payload.password)
    return {
        "token": token,
        "token_type": "Bearer",
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=24),
    }


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def admin_logout(
    token: str = Depends(require_admin_token),
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> None:
    _service(session, settings).logout(token)


@router.get("/keys", response_model=list[AdminKeyRecord])
def list_admin_keys(
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    app_id: UUID | None = None,
    device_id: UUID | None = None,
    status: KeyState | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[AdminKeyRecord]:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    filters = AdminKeyFilter(app_id=app_id, device_id=device_id, status=status, limit=limit, offset=offset)
    return _service(session, settings).list_keys(filters)


@router.get("/keys/{key_id}", response_model=AdminKeyRecord)
def get_admin_key(
    key_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminKeyRecord:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    service = _service(session, settings)
    key = service.get_key(key_id)
    return AdminKeyRecord(
        id=key.id,
        device_id=key.device_id,
        app_id=key.device.app_id,
        key_prefix=key.key_prefix,
        status=key.effective_status(),
        created_at=key.created_at,
        activated_at=key.activated_at,
        expires_at=key.expires_at,
        revoked_at=key.revoked_at,
        last_verified_at=key.last_verified_at,
        verify_count=key.verify_count,
    )


@router.post("/keys/{key_id}/revoke", response_model=AdminKeyRecord)
def revoke_admin_key(
    key_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    payload: AdminKeyRevokeRequest | None = None,
) -> AdminKeyRecord:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    service = _service(session, settings)
    key = service.get_key(key_id)
    service.key_service.admin_revoke(key, payload.reason if payload else "admin_revoked")
    service.audit.record(
        "key.admin_revoked",
        actor_type="admin",
        actor_id=admin.username,
        device=key.device,
        key=key,
        details={"reason": payload.reason if payload else "admin_revoked"},
    )
    session.flush()
    return AdminKeyRecord(
        id=key.id,
        device_id=key.device_id,
        app_id=key.device.app_id,
        key_prefix=key.key_prefix,
        status=key.effective_status(),
        created_at=key.created_at,
        activated_at=key.activated_at,
        expires_at=key.expires_at,
        revoked_at=key.revoked_at,
        last_verified_at=key.last_verified_at,
        verify_count=key.verify_count,
    )


@router.post("/keys/{key_id}/extend", response_model=AdminKeyRecord)
def extend_admin_key(
    key_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    payload: AdminKeyExtendRequest | None = None,
) -> AdminKeyRecord:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    service = _service(session, settings)
    key = service.get_key(key_id)
    snapshot = service.key_service.admin_extend(key, payload.hours)
    service.audit.record(
        "key.admin_extended",
        actor_type="admin",
        actor_id=admin.username,
        device=key.device,
        key=key,
        details={"hours": payload.hours},
    )
    session.flush()
    return AdminKeyRecord(
        id=key.id,
        device_id=key.device_id,
        app_id=key.device.app_id,
        key_prefix=key.key_prefix,
        status=snapshot.status,
        created_at=key.created_at,
        activated_at=key.activated_at,
        expires_at=key.expires_at,
        revoked_at=key.revoked_at,
        last_verified_at=key.last_verified_at,
        verify_count=key.verify_count,
    )


@router.post("/keys/{key_id}/rotate", response_model=AdminKeyRotateResponse)
def rotate_admin_key(
    key_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    payload: AdminKeyExtendRequest | None = None,
) -> AdminKeyRotateResponse:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    service = _service(session, settings)
    key = service.get_key(key_id)
    ttl = payload.hours if payload else settings.key_ttl_hours
    result = service.key_service.admin_rotate(key, ttl)
    return AdminKeyRotateResponse(
        key_id=result.key_id,
        previous_key_id=key.id,
        key=result.key,
        expires_at=result.expires_at,
    )


@router.get("/devices", response_model=list[AdminDeviceRecord])
def list_admin_devices(
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[AdminDeviceRecord]:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    return _service(session, settings).list_devices(limit=limit, offset=offset)


@router.get("/devices/{device_id}", response_model=AdminDeviceRecord)
def get_admin_device(
    device_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminDeviceRecord:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    from ...db.models import Device

    device = session.get(Device, device_id)
    if device is None:
        from ...errors import ApiError

        raise ApiError("DEVICE_NOT_FOUND", detail="Device not found")
    return AdminDeviceRecord(
        id=device.id,
        app_id=device.app_id,
        platform=device.platform,
        status=getattr(device.status, "value", device.status),
        hwid_fingerprint=device.hwid_hash[:12],
        created_at=device.created_at,
        last_seen_at=device.last_seen_at,
        revoked_at=device.revoked_at,
    )


@router.post("/devices/{device_id}/revoke", response_model=AdminDeviceRevokeResponse)
def revoke_admin_device(
    device_id: UUID,
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminDeviceRevokeResponse:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    revoked = _service(session, settings).revoke_device(device_id)
    return AdminDeviceRevokeResponse(device_id=device_id, revoked_key_count=revoked)


@router.get("/audit", response_model=list)
def list_admin_audit(
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
    event_type: str | None = None,
    device_id: UUID | None = None,
    key_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    query = AdminAuditQuery(
        event_type=event_type, device_id=device_id, key_id=key_id, limit=limit, offset=offset
    )
    return _service(session, settings).audit_events(query)


@router.get("/stats", response_model=dict)
def admin_stats(
    request: Request,
    admin=Depends(get_admin),
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    _rate_limit(request, session, settings, settings.rate_limit_admin_per_ip)
    return _service(session, settings).stats().model_dump()
