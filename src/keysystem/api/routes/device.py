"""Device registration and challenge/response authentication endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status

from ..deps import get_settings, signed_device_auth
from ..request import client_ip
from ...config import Settings
from ...db.database import get_db
from ...models import (
    ChallengeRequest,
    ChallengeResponse,
    DeviceRegistrationRequest,
    DeviceRegistrationResponse,
    DeviceTokenResponse,
    VerifyChallengeRequest,
)
from ...services.device_service import DeviceService, hash_hwid
from ...security.rate_limit import RateLimiter

router = APIRouter(prefix="/api/device", tags=["Device"])


def _rate_limit(request: Request, session, settings: Settings, scope: str, key: str, limit: int) -> None:
    RateLimiter(session, settings).consume(scope, key, limit, 60)


@router.post("/register", response_model=DeviceRegistrationResponse, status_code=status.HTTP_201_CREATED)
def register_device(
    payload: DeviceRegistrationRequest,
    request: Request,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DeviceRegistrationResponse:
    _rate_limit(
        request,
        session,
        settings,
        "device.register.ip",
        client_ip(request, settings) or "unknown",
        settings.rate_limit_registrations_per_ip,
    )
    service = DeviceService(session, settings)
    result = service.register(
        hwid=payload.hwid,
        platform=payload.platform,
        public_key_jwk=payload.public_key_jwk,
        app_id=payload.app_id,
        client_version=payload.client_version,
    )
    return DeviceRegistrationResponse(
        device_id=result.device.id,
        credential_id=result.credential.id,
        app_id=result.device.app_id,
        platform=result.device.platform,
        status=getattr(result.device.status, "value", result.device.status),
    )


@router.post("/challenge", response_model=ChallengeResponse)
def issue_challenge(
    payload: ChallengeRequest,
    request: Request,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChallengeResponse:
    _rate_limit(
        request,
        session,
        settings,
        "device.challenge.ip",
        client_ip(request, settings) or "unknown",
        settings.rate_limit_registrations_per_ip,
    )
    _rate_limit(
        request,
        session,
        settings,
        "device.challenge.hwid",
        hash_hwid(UUID(str(payload.app_id)) if payload.app_id else UUID(int=0), payload.hwid)[:16],
        settings.rate_limit_challenges_per_device,
    )
    result = DeviceService(session, settings).issue_challenge(
        hwid=payload.hwid, app_id=payload.app_id
    )
    return ChallengeResponse(
        challenge_id=result.challenge_id,
        challenge=result.challenge,
        expires_at=result.expires_at,
        credential_id=result.credential_id,
        signing_input=result.signing_input,
    )


@router.post("/verify", response_model=DeviceTokenResponse)
def verify_challenge(
    payload: VerifyChallengeRequest,
    request: Request,
    session=Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DeviceTokenResponse:
    _rate_limit(
        request,
        session,
        settings,
        "device.verify.ip",
        client_ip(request, settings) or "unknown",
        settings.rate_limit_registrations_per_ip,
    )
    result = DeviceService(session, settings).verify_challenge(
        hwid=payload.hwid,
        challenge_id=payload.challenge_id,
        challenge=payload.challenge,
        signature=payload.signature,
        app_id=payload.app_id,
        credential_id=payload.credential_id,
    )
    return DeviceTokenResponse(
        device_id=result.device_id,
        credential_id=result.credential_id,
        token=result.token,
        expires_at=result.expires_at,
    )


@router.get("/info", response_model=dict)
def device_info(
    auth=Depends(signed_device_auth),
) -> dict:
    return {
        "device_id": str(auth.device.id),
        "app_id": str(auth.device.app_id),
        "platform": getattr(auth.device.platform, "value", auth.device.platform),
        "status": getattr(auth.device.status, "value", auth.device.status),
        "credential_id": str(auth.credential.id),
    }
