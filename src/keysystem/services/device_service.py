"""Device registration, challenge/response authentication and revocation."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import Settings
from ..crypto.signature import canonical_challenge, public_key_from_jwk
from ..db.models import App, Device, DeviceCredential, DeviceChallenge, DeviceStatus, DeviceToken, Key, KeyStatus
from ..errors import ApiError
from ..models import Platform
from ..security.audit import AuditService
from ..security.request_auth import verify_challenge_signature
from ..security.tokens import hash_challenge, hash_token, new_challenge, new_token


@dataclass(frozen=True)
class DeviceRegistrationResult:
    device: Device
    credential: DeviceCredential


@dataclass(frozen=True)
class ChallengeResult:
    challenge_id: UUID
    challenge: str
    expires_at: datetime
    credential_id: UUID
    signing_input: str


@dataclass(frozen=True)
class TokenIssueResult:
    token: str
    expires_at: datetime
    credential_id: UUID
    device_id: UUID


def hash_hwid(app_id: UUID, hwid: str) -> str:
    message = f"keysystem-hwid-v1\x00{app_id}\x00{hwid}".encode("utf-8")
    return hashlib.sha256(message).hexdigest()


class DeviceService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self.session = session
        self.settings = settings
        self.audit = AuditService(session)

    def _resolve_app(self, app_id: Optional[UUID]) -> App:
        if app_id is not None:
            app = self.session.get(App, app_id)
            if app is None:
                raise ApiError("APP_NOT_FOUND", detail="Application not found")
            if not app.active:
                raise ApiError("APP_DISABLED", detail="Application is disabled")
            return app
        app = self.session.execute(
            select(App).where(App.slug == self.settings.default_app_slug)
        ).scalar_one_or_none()
        if app is None:
            raise ApiError("APP_NOT_FOUND", detail="Default application is not configured")
        if not app.active:
            raise ApiError("APP_DISABLED", detail="Application is disabled")
        return app

    def register(
        self,
        *,
        hwid: str,
        platform: Platform,
        public_key_jwk: dict,
        app_id: Optional[UUID] = None,
        client_version: Optional[str] = None,
    ) -> DeviceRegistrationResult:
        app = self._resolve_app(app_id)
        fingerprint = hash_hwid(app.id, hwid)
        now = datetime.now(timezone.utc)
        device = self.session.execute(
            select(Device).where(Device.app_id == app.id, Device.hwid_hash == fingerprint)
        ).scalar_one_or_none()
        if device is not None:
            if device.status == DeviceStatus.REVOKED:
                raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")
            active_credentials = [
                credential
                for credential in device.credentials
                if credential.revoked_at is None
            ]
            for credential in active_credentials:
                if public_key_from_jwk(credential.public_key).public_numbers() == public_key_from_jwk(public_key_jwk).public_numbers():
                    device.last_seen_at = now
                    self.session.flush()
                    return DeviceRegistrationResult(device=device, credential=credential)
            for credential in active_credentials:
                credential.revoked_at = now
            self.session.execute(
                update(DeviceToken)
                .where(DeviceToken.device_id == device.id, DeviceToken.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            credential = DeviceCredential(
                device_id=device.id,
                public_key=public_key_jwk,
                algorithm="ES256",
                created_at=now,
            )
            self.session.add(credential)
            self.session.flush()
            device.last_seen_at = now
            self.audit.record(
                "device.credential_rotated",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                details={"credential_id": str(credential.id), "client_version": client_version},
            )
            return DeviceRegistrationResult(device=device, credential=credential)

        device = Device(
            app_id=app.id,
            hwid_hash=fingerprint,
            platform=platform,
            status=DeviceStatus.ACTIVE,
            created_at=now,
            last_seen_at=now,
        )
        self.session.add(device)
        try:
            self.session.flush()
        except IntegrityError:
            # A concurrent registration won the unique-constraint race.  The
            # caller can retry; this path is rare and avoids a partial insert.
            self.session.rollback()
            existing = self.session.execute(
                select(Device).where(Device.app_id == app.id, Device.hwid_hash == fingerprint)
            ).scalar_one_or_none()
            if existing is None:
                raise ApiError("INTERNAL_ERROR", detail="Could not register device")
            return self.register(
                hwid=hwid,
                platform=platform,
                public_key_jwk=public_key_jwk,
                app_id=app.id,
                client_version=client_version,
            )
        credential = DeviceCredential(
            device_id=device.id,
            public_key=public_key_jwk,
            algorithm="ES256",
            created_at=now,
        )
        self.session.add(credential)
        self.session.flush()
        self.audit.record(
            "device.registered",
            actor_type="device",
            actor_id=str(device.id),
            device=device,
            details={"credential_id": str(credential.id), "client_version": client_version},
        )
        return DeviceRegistrationResult(device=device, credential=credential)

    def issue_challenge(self, *, hwid: str, app_id: Optional[UUID] = None) -> ChallengeResult:
        app = self._resolve_app(app_id)
        fingerprint = hash_hwid(app.id, hwid)
        device = self.session.execute(
            select(Device).where(Device.app_id == app.id, Device.hwid_hash == fingerprint)
        ).scalar_one_or_none()
        if device is None:
            raise ApiError("DEVICE_NOT_FOUND", detail="Device not found")
        if device.status == DeviceStatus.REVOKED:
            raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")
        credential = next(
            (item for item in device.credentials if item.revoked_at is None), None
        )
        if credential is None:
            raise ApiError("DEVICE_CREDENTIAL_INVALID", detail="Device credential is not valid")
        raw_challenge = new_challenge()
        challenge = DeviceChallenge(
            device_id=device.id,
            credential_id=credential.id,
            challenge_hash=hash_challenge(raw_challenge),
            expires_at=datetime.now(timezone.utc)
            + timedelta(seconds=self.settings.challenge_ttl_seconds),
            created_at=datetime.now(timezone.utc),
        )
        self.session.add(challenge)
        self.session.flush()
        device.last_seen_at = challenge.created_at
        return ChallengeResult(
            challenge_id=challenge.id,
            challenge=raw_challenge,
            expires_at=challenge.expires_at,
            credential_id=credential.id,
            signing_input=canonical_challenge(raw_challenge).decode("ascii"),
        )

    def verify_challenge(
        self,
        *,
        hwid: str,
        challenge_id: UUID,
        challenge: str,
        signature: str,
        app_id: Optional[UUID] = None,
        credential_id: Optional[UUID] = None,
    ) -> TokenIssueResult:
        app = self._resolve_app(app_id)
        fingerprint = hash_hwid(app.id, hwid)
        device = self.session.execute(
            select(Device).where(Device.app_id == app.id, Device.hwid_hash == fingerprint)
        ).scalar_one_or_none()
        if device is None:
            raise ApiError("DEVICE_NOT_FOUND", detail="Device not found")
        if device.status == DeviceStatus.REVOKED:
            raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")
        challenge_record = self.session.get(DeviceChallenge, challenge_id)
        if challenge_record is None or challenge_record.device_id != device.id:
            raise ApiError("INVALID_CHALLENGE", detail="Challenge is invalid")
        if challenge_record.consumed_at is not None:
            raise ApiError("INVALID_CHALLENGE", detail="Challenge has already been used")
        if challenge_record.expires_at <= datetime.now(timezone.utc):
            raise ApiError("INVALID_CHALLENGE", detail="Challenge has expired")
        if credential_id is not None and challenge_record.credential_id != credential_id:
            raise ApiError("INVALID_CHALLENGE", detail="Challenge does not match this credential")
        credential = self.session.get(DeviceCredential, challenge_record.credential_id)
        if credential is None or credential.revoked_at is not None:
            raise ApiError("DEVICE_CREDENTIAL_INVALID", detail="Device credential is no longer valid")
        if hash_challenge(challenge) != challenge_record.challenge_hash:
            raise ApiError("INVALID_CHALLENGE", detail="Challenge value does not match")
        try:
            verify_challenge_signature(credential, challenge, signature)
        except ApiError:
            self.audit.record(
                "device.authentication_failed",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                details={"challenge_id": str(challenge_id)},
            )
            raise
        challenge_record.consumed_at = datetime.now(timezone.utc)
        self.session.execute(
            update(DeviceToken)
            .where(DeviceToken.device_id == device.id, DeviceToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(timezone.utc))
        )
        raw_token = new_token()
        token = DeviceToken(
            device_id=device.id,
            credential_id=credential.id,
            token_hash=hash_token(raw_token),
            expires_at=datetime.now(timezone.utc)
            + timedelta(seconds=self.settings.device_token_ttl_seconds),
            created_at=datetime.now(timezone.utc),
        )
        self.session.add(token)
        self.session.flush()
        device.last_seen_at = datetime.now(timezone.utc)
        self.audit.record(
            "device.authenticated",
            actor_type="device",
            actor_id=str(device.id),
            device=device,
            details={"credential_id": str(credential.id), "challenge_id": str(challenge_id)},
        )
        return TokenIssueResult(
            token=raw_token,
            expires_at=token.expires_at,
            credential_id=credential.id,
            device_id=device.id,
        )

    def revoke_device(self, device: Device) -> int:
        now = datetime.now(timezone.utc)
        key_result = self.session.execute(
            update(Key)
            .where(Key.device_id == device.id, Key.status == KeyStatus.ACTIVE)
            .values(
                status=KeyStatus.REVOKED,
                revoked_at=now,
                revoked_reason="device_revoked",
            )
        )
        self.session.execute(
            update(DeviceCredential)
            .where(DeviceCredential.device_id == device.id, DeviceCredential.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        self.session.execute(
            update(DeviceToken)
            .where(DeviceToken.device_id == device.id, DeviceToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        device.status = DeviceStatus.REVOKED
        device.revoked_at = now
        device.last_seen_at = now
        self.session.flush()
        return int(key_result.rowcount or 0)

    def mark_expired_keys(self) -> int:
        now = datetime.now(timezone.utc)
        result = self.session.execute(
            update(Key)
            .where(Key.status == KeyStatus.ACTIVE, Key.expires_at.is_not(None), Key.expires_at <= now)
            .values(status=KeyStatus.EXPIRED)
        )
        self.session.flush()
        return int(result.rowcount or 0)
