"""Device-token authentication and per-request signature verification."""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from fastapi import Request
from sqlalchemy import select, text

from ..config import Settings
from ..crypto.signature import (
    b64url_decode,
    canonical_challenge,
    canonical_request,
    public_key_from_jwk,
    verify_p256_signature,
)
from ..errors import ApiError
from ..db.models import Device, DeviceCredential, DeviceStatus, DeviceToken
from .tokens import hash_token, validate_nonce


@dataclass(frozen=True)
class DeviceAuthContext:
    device: Device
    credential: DeviceCredential
    token: DeviceToken


@dataclass(frozen=True)
class RequestSignatureContext:
    timestamp_ms: int
    nonce: str


def authenticate_device_token(session, token: str) -> DeviceAuthContext:
    if not token:
        raise ApiError("UNAUTHORIZED", detail="Device token is required")
    now = datetime.now(timezone.utc)
    row = session.execute(
        select(DeviceToken, DeviceCredential, Device)
        .join(DeviceCredential, DeviceCredential.id == DeviceToken.credential_id)
        .join(Device, Device.id == DeviceToken.device_id)
        .where(
            DeviceToken.token_hash == hash_token(token),
            DeviceToken.revoked_at.is_(None),
            DeviceToken.expires_at > now,
            DeviceCredential.revoked_at.is_(None),
            Device.status == DeviceStatus.ACTIVE,
        )
    ).one_or_none()
    if row is None:
        raise ApiError("TOKEN_INVALID", detail="Device token is invalid or expired")
    token_row, credential, device = row
    token_row.last_used_at = now
    credential.last_used_at = now
    session.flush()
    return DeviceAuthContext(device=device, credential=credential, token=token_row)


async def verify_request_signature(
    session,
    request: Request,
    credential: DeviceCredential,
    settings: Settings,
    body: Optional[bytes] = None,
) -> RequestSignatureContext:
    """Verify X-Key-System-Signature and atomically consume the nonce."""

    signature = request.headers.get("x-key-system-signature", "")
    timestamp_raw = request.headers.get("x-key-system-timestamp", "")
    nonce = request.headers.get("x-key-system-nonce", "")
    if not signature or not timestamp_raw or not nonce:
        raise ApiError("INVALID_SIGNATURE", detail="Missing request signature headers")
    if not validate_nonce(nonce):
        raise ApiError("INVALID_SIGNATURE", detail="Invalid request nonce")
    try:
        timestamp_ms = int(timestamp_raw)
    except ValueError as exc:
        raise ApiError("INVALID_SIGNATURE", detail="Invalid request timestamp") from exc
    now_ms = int(time.time() * 1000)
    if abs(now_ms - timestamp_ms) > settings.request_clock_skew_seconds * 1000:
        raise ApiError("INVALID_SIGNATURE", detail="Request timestamp is outside the allowed window")

    raw_body = body if body is not None else await request.body()
    max_body = getattr(settings, "max_request_body_bytes", 1_000_000)
    if len(raw_body) > max_body:
        raise ApiError("PAYLOAD_TOO_LARGE", detail="Request body is too large")

    try:
        signature_bytes = b64url_decode(signature)
    except ValueError as exc:
        raise ApiError("INVALID_SIGNATURE", detail="Signature is not valid base64url") from exc
    if len(signature_bytes) != 64:
        raise ApiError("INVALID_SIGNATURE", detail="Signature has the wrong length")

    canonical = canonical_request(
        request.method,
        request.url.path,
        request.url.query,
        raw_body,
        timestamp_ms,
        nonce,
    )
    try:
        public_key = public_key_from_jwk(credential.public_key)
        verify_p256_signature(public_key, signature_bytes, canonical)
    except ApiError as exc:
        raise ApiError("INVALID_SIGNATURE", detail="Request signature is invalid") from exc

    expires_at = datetime.fromtimestamp(
        (timestamp_ms // 1000) + settings.nonce_ttl_seconds, tz=timezone.utc
    )
    result = session.execute(
        text(
            """
            INSERT INTO request_nonces (id, device_id, nonce, expires_at)
            VALUES (gen_random_uuid(), :device_id, :nonce, :expires_at)
            ON CONFLICT (device_id, nonce) DO NOTHING
            """
        ),
        {
            "device_id": credential.device_id,
            "nonce": nonce,
            "expires_at": expires_at,
        },
    )
    if result.rowcount == 0:
        raise ApiError("REPLAY_DETECTED", detail="Request nonce has already been used")
    session.flush()
    return RequestSignatureContext(timestamp_ms=timestamp_ms, nonce=nonce)


def verify_challenge_signature(credential: DeviceCredential, challenge: str, signature: str) -> None:
    try:
        signature_bytes = b64url_decode(signature)
    except ValueError as exc:
        raise ApiError("INVALID_SIGNATURE", detail="Signature is not valid base64url") from exc
    if len(signature_bytes) != 64:
        raise ApiError("INVALID_SIGNATURE", detail="Signature has the wrong length")
    public_key = public_key_from_jwk(credential.public_key)
    verify_p256_signature(public_key, signature_bytes, canonical_challenge(challenge))


def signature_payload_bytes(method: str, path: str, query: str, body: bytes, timestamp_ms: int, nonce: str) -> bytes:
    """Convenience wrapper used by tests and SDK parity checks."""

    return canonical_request(method, path, query, body, timestamp_ms, nonce)
