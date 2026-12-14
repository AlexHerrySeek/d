"""Key lifecycle: generation, activation, verification, refresh and revocation."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, pepper_bytes
from ..crypto.key_codec import (
    KeyFormat,
    key_hash,
    key_prefix,
    normalize_key,
)
from ..db.models import Device, DeviceStatus, Key, KeyStatus, KeyVerification
from ..errors import ApiError
from ..security.audit import AuditService


@dataclass(frozen=True)
class GeneratedKeyResult:
    key: str
    key_id: UUID
    status: KeyStatus
    format: KeyFormat
    activated_at: Optional[datetime]
    expires_at: Optional[datetime]
    prefix: str


@dataclass(frozen=True)
class KeySnapshot:
    key_id: UUID
    status: KeyStatus
    key_prefix: str
    key_format: str
    activated_at: Optional[datetime]
    expires_at: Optional[datetime]
    revoked_at: Optional[datetime]
    revoked_reason: Optional[str]
    last_verified_at: Optional[datetime]
    verify_count: int
    remaining_seconds: Optional[int]


@dataclass(frozen=True)
class VerificationOutcome:
    valid: bool
    reason: Optional[str]
    key: Optional[Key]


@dataclass(frozen=True)
class RefreshOutcome:
    key_id: UUID
    mode: str
    status: KeyStatus
    expires_at: datetime
    remaining_seconds: int
    new_key: Optional[str] = None
    replaced_key_id: Optional[UUID] = None


@dataclass(frozen=True)
class RevokeOutcome:
    key_id: UUID
    revoked_at: datetime


class KeyService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self.session = session
        self.settings = settings
        self.audit = AuditService(session)
        self.format = KeyFormat.from_settings(
            settings.key_groups, settings.key_chars_per_group
        )
        self.pepper = pepper_bytes(settings.key_hash_pepper)

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------
    def _format_label(self) -> str:
        return f"{self.format.groups}x{self.format.chars_per_group}-crockford"

    def _ttl_hours(self, requested: Optional[int], *, allow_default: bool = True) -> int:
        if requested is None:
            if not allow_default:
                raise ApiError("INVALID_REQUEST", detail="ttl_hours is required")
            return self.settings.key_ttl_hours
        if requested < 1 or requested > self.settings.max_key_ttl_hours:
            raise ApiError(
                "INVALID_REQUEST",
                detail=f"ttl_hours must be between 1 and {self.settings.max_key_ttl_hours}",
            )
        return requested

    def _remaining(self, expires_at: Optional[datetime], now: datetime) -> Optional[int]:
        if expires_at is None:
            return None
        return max(0, int((expires_at - now).total_seconds()))

    def _snapshot(self, key: Key, now: Optional[datetime] = None) -> KeySnapshot:
        now = now or datetime.now(timezone.utc)
        return KeySnapshot(
            key_id=key.id,
            status=key.effective_status(now),
            key_prefix=key.key_prefix,
            key_format=key.key_format,
            activated_at=key.activated_at,
            expires_at=key.expires_at,
            revoked_at=key.revoked_at,
            revoked_reason=key.revoked_reason,
            last_verified_at=key.last_verified_at,
            verify_count=key.verify_count,
            remaining_seconds=self._remaining(key.expires_at, now),
        )

    def _load_for_device(self, device: Device, *, key_id: Optional[UUID] = None, key: Optional[str] = None) -> Key:
        if key_id is not None:
            record = self.session.get(Key, key_id)
            if record is None or record.device_id != device.id:
                raise ApiError("KEY_NOT_FOUND", detail="Key not found")
            return record
        if not key:
            raise ApiError("INVALID_REQUEST", detail="key_id or key is required")
        try:
            normalized = normalize_key(key, self.format)
        except ValueError as exc:
            raise ApiError("INVALID_KEY", detail="Key format is invalid") from exc
        record = self.session.execute(
            select(Key).where(
                Key.device_id == device.id,
                Key.key_hash == key_hash(normalized, self.pepper),
            )
        ).scalar_one_or_none()
        if record is None:
            raise ApiError("KEY_NOT_FOUND", detail="Key not found")
        return record

    def _revoke_existing_active(self, device: Device, *, reason: str, replaced_by: Optional[UUID] = None) -> None:
        active = self.session.execute(
            select(Key).where(
                Key.device_id == device.id,
                Key.status == KeyStatus.ACTIVE,
            )
        ).scalar_one_or_none()
        if active is None:
            return
        active.status = KeyStatus.REVOKED
        active.revoked_at = datetime.now(timezone.utc)
        active.revoked_reason = reason
        if replaced_by is not None:
            active.replaced_by_key_id = replaced_by
        # Flush before activating/replacing so the partial unique index does not
        # see two active rows in the same unit of work.
        self.session.flush()

    # ------------------------------------------------------------------
    # Generate / activate
    # ------------------------------------------------------------------
    def generate(
        self,
        device: Device,
        *,
        activate: bool = True,
        ttl_hours: Optional[int] = None,
        replace: bool = True,
    ) -> GeneratedKeyResult:
        now = datetime.now(timezone.utc)
        ttl = self._ttl_hours(ttl_hours)
        device = self.session.execute(
            select(Device).where(Device.id == device.id).with_for_update()
        ).scalar_one_or_none()
        if device is None or device.status != DeviceStatus.ACTIVE:
            raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")

        existing_active = self.session.execute(
            select(Key).where(
                Key.device_id == device.id,
                Key.status == KeyStatus.ACTIVE,
            )
        ).scalar_one_or_none()
        if existing_active is not None and not replace:
            raise ApiError("ACTIVE_KEY_EXISTS", detail="This device already has an active key")

        pending = self.session.execute(
            select(Key).where(
                Key.device_id == device.id,
                Key.status == KeyStatus.PENDING,
            )
        ).scalar_one_or_none()
        if pending is not None:
            pending.status = KeyStatus.REVOKED
            pending.revoked_at = now
            pending.revoked_reason = "replaced_by_new_key"

        if activate and existing_active is not None:
            existing_active.status = KeyStatus.REVOKED
            existing_active.revoked_at = now
            existing_active.revoked_reason = "replaced_by_new_key"

        plaintext = self._generate_plaintext()
        normalized = self._normalized_plaintext(plaintext)
        key_id = uuid.uuid4()
        record = Key(
            id=key_id,
            device_id=device.id,
            key_hash=key_hash(normalized, self.pepper),
            key_prefix=key_prefix(self.format, normalized),
            key_format=self._format_label(),
            status=KeyStatus.ACTIVE if activate else KeyStatus.PENDING,
            created_at=now,
            activated_at=now if activate else None,
            expires_at=now + timedelta(hours=ttl) if activate else None,
            verify_count=0,
        )
        self.session.add(record)
        try:
            self.session.flush()
        except Exception:
            # The caller's session dependency rolls back; do not leave a
            # partially visible transaction behind.
            raise
        if existing_active is not None and activate:
            existing_active.replaced_by_key_id = key_id
        if activate:
            existing_active_id = existing_active.id if existing_active is not None else None
            if existing_active_id is not None:
                self.audit.record(
                    "key.replaced",
                    actor_type="device",
                    actor_id=str(device.id),
                    device=device,
                    key=existing_active,
                    details={"replacement_key_id": str(key_id)},
                )
            self.audit.record(
                "key.activated",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                key=record,
                details={"ttl_hours": ttl},
            )
        else:
            self.audit.record(
                "key.generated",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                key=record,
                details={"activated": False},
            )
        self.session.flush()
        return GeneratedKeyResult(
            key=plaintext,
            key_id=record.id,
            status=record.status,
            format=self.format,
            activated_at=record.activated_at,
            expires_at=record.expires_at,
            prefix=record.key_prefix,
        )

    def _generate_plaintext(self) -> str:
        # Imported lazily so the module remains easy to test with a fake format.
        from ..crypto.key_codec import generate_key

        return generate_key(self.format)

    def _normalized_plaintext(self, plaintext: str) -> str:
        return normalize_key(plaintext, self.format)

    def activate(
        self,
        device: Device,
        key: str,
        *,
        ttl_hours: Optional[int] = None,
    ) -> KeySnapshot:
        now = datetime.now(timezone.utc)
        ttl = self._ttl_hours(ttl_hours)
        record = self._load_for_device(device, key=key)
        if record.device_id != device.id:
            raise ApiError("KEY_NOT_BOUND_TO_DEVICE", detail="Key is not bound to this device")
        if record.status == KeyStatus.REVOKED:
            raise ApiError("KEY_REVOKED", detail="Key has been revoked")
        if record.status == KeyStatus.ACTIVE:
            if record.expires_at is not None and record.expires_at <= now:
                record.status = KeyStatus.EXPIRED
                self.session.flush()
                raise ApiError("KEY_EXPIRED", detail="Key has expired")
            return self._snapshot(record, now)
        if record.status != KeyStatus.PENDING:
            raise ApiError("KEY_PENDING", detail="Key has not been activated")
        device = self.session.execute(
            select(Device).where(Device.id == device.id).with_for_update()
        ).scalar_one_or_none()
        if device is None or device.status != DeviceStatus.ACTIVE:
            raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")
        self._revoke_existing_active(device, reason="replaced_by_new_key", replaced_by=record.id)
        record.status = KeyStatus.ACTIVE
        record.activated_at = now
        record.expires_at = now + timedelta(hours=ttl)
        self.session.flush()
        self.audit.record(
            "key.activated",
            actor_type="device",
            actor_id=str(device.id),
            device=device,
            key=record,
            details={"ttl_hours": ttl},
        )
        self.session.flush()
        return self._snapshot(record, now)

    # ------------------------------------------------------------------
    # Verify / status
    # ------------------------------------------------------------------
    def verify(self, device: Device, key: str) -> VerificationOutcome:
        now = datetime.now(timezone.utc)
        try:
            normalized = normalize_key(key, self.format)
        except ValueError as exc:
            raise ApiError("INVALID_KEY", detail="Key format is invalid") from exc
        record = self.session.execute(
            select(Key).where(
                Key.device_id == device.id,
                Key.key_hash == key_hash(normalized, self.pepper),
            )
        ).scalar_one_or_none()
        if record is None:
            # A key belonging to another device is deliberately indistinguishable
            # from an unknown key in the API response.  The server never returns a
            # plaintext key or a cross-device success.
            return VerificationOutcome(valid=False, reason="invalid", key=None)
        if record.status == KeyStatus.REVOKED:
            self._record_invalid(record, device, "revoked")
            return VerificationOutcome(valid=False, reason="revoked", key=record)
        if record.status == KeyStatus.PENDING:
            self._record_invalid(record, device, "pending")
            return VerificationOutcome(valid=False, reason="pending", key=record)
        if record.status == KeyStatus.ACTIVE:
            if record.expires_at is not None and record.expires_at <= now:
                record.status = KeyStatus.EXPIRED
                self.session.flush()
                self._record_invalid(record, device, "expired")
                return VerificationOutcome(valid=False, reason="expired", key=record)
            record.last_verified_at = now
            record.verify_count += 1
            self.session.flush()
            self._record_valid(record, device, now)
            self.audit.record(
                "key.verified",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                key=record,
                details={"remaining_seconds": self._remaining(record.expires_at, now)},
            )
            return VerificationOutcome(valid=True, reason=None, key=record)
        self._record_invalid(record, device, "invalid_state")
        return VerificationOutcome(valid=False, reason="invalid", key=record)

    def _record_invalid(self, record: Key, device: Device, reason: str) -> None:
        self.session.add(
            KeyVerification(
                key_id=record.id,
                device_id=device.id,
                result="invalid",
                reason=reason,
            )
        )
        self.session.flush()

    def _record_valid(self, record: Key, device: Device, now: datetime) -> None:
        self.session.add(
            KeyVerification(
                key_id=record.id,
                device_id=device.id,
                result="valid",
                reason=None,
            )
        )
        self.session.flush()

    def status(self, device: Device, key_id: Optional[UUID] = None) -> KeySnapshot:
        if key_id is not None:
            record = self._load_for_device(device, key_id=key_id)
            return self._snapshot(record)
        record = self.session.execute(
            select(Key)
            .where(Key.device_id == device.id)
            .order_by(Key.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        if record is None:
            raise ApiError("KEY_NOT_FOUND", detail="No key found for this device")
        return self._snapshot(record)

    # ------------------------------------------------------------------
    # Refresh / revoke
    # ------------------------------------------------------------------
    def refresh(
        self,
        device: Device,
        *,
        key_id: Optional[UUID] = None,
        key: Optional[str] = None,
        mode: str = "extend",
        ttl_hours: Optional[int] = None,
    ) -> RefreshOutcome:
        now = datetime.now(timezone.utc)
        ttl = self._ttl_hours(ttl_hours)
        record = self._load_for_device(device, key_id=key_id, key=key)
        if record.status == KeyStatus.REVOKED:
            raise ApiError("KEY_REVOKED", detail="Key has been revoked")
        if record.status == KeyStatus.PENDING:
            raise ApiError("KEY_PENDING", detail="Key has not been activated")
        if record.status == KeyStatus.EXPIRED or (
            record.status == KeyStatus.ACTIVE
            and record.expires_at is not None
            and record.expires_at <= now
        ):
            if mode == "rotate" and self.settings.allow_refresh_expired:
                record.status = KeyStatus.EXPIRED
                self.session.flush()
                return self._rotate(device, record, ttl, now, replaced_key_id=record.id)
            raise ApiError("KEY_EXPIRED", detail="Key has expired")

        if mode == "extend":
            max_total = None
            if record.activated_at is not None:
                max_total = record.activated_at + timedelta(hours=self.settings.max_key_total_hours)
            candidate = now + timedelta(hours=ttl)
            if max_total is not None and candidate > max_total:
                candidate = max_total
            if candidate <= record.expires_at:
                raise ApiError("TTL_CAP_REACHED", detail="Key has reached its maximum lifetime")
            record.expires_at = candidate
            self.session.flush()
            self.audit.record(
                "key.extended",
                actor_type="device",
                actor_id=str(device.id),
                device=device,
                key=record,
                details={"ttl_hours": ttl, "new_expires_at": candidate.isoformat()},
            )
            self.session.flush()
            return RefreshOutcome(
                key_id=record.id,
                mode="extend",
                status=KeyStatus.ACTIVE,
                expires_at=record.expires_at,
                remaining_seconds=self._remaining(record.expires_at, now),
            )
        if mode == "rotate":
            return self._rotate(device, record, ttl, now, replaced_key_id=record.id)
        raise ApiError("INVALID_REQUEST", detail="mode must be extend or rotate")

    def _rotate(
        self,
        device: Device,
        previous: Key,
        ttl: int,
        now: datetime,
        *,
        replaced_key_id: Optional[UUID] = None,
    ) -> RefreshOutcome:
        previous.status = KeyStatus.REVOKED
        previous.revoked_at = now
        previous.revoked_reason = "rotated"
        self.session.flush()
        plaintext = self._generate_plaintext()
        normalized = self._normalized_plaintext(plaintext)
        key_id = uuid.uuid4()
        record = Key(
            id=key_id,
            device_id=device.id,
            key_hash=key_hash(normalized, self.pepper),
            key_prefix=key_prefix(self.format, normalized),
            key_format=self._format_label(),
            status=KeyStatus.ACTIVE,
            created_at=now,
            activated_at=now,
            expires_at=now + timedelta(hours=ttl),
            verify_count=0,
        )
        self.session.add(record)
        self.session.flush()
        previous.replaced_by_key_id = key_id
        self.audit.record(
            "key.rotated",
            actor_type="device",
            actor_id=str(device.id),
            device=device,
            key=previous,
            details={"replacement_key_id": str(key_id), "ttl_hours": ttl},
        )
        self.session.flush()
        return RefreshOutcome(
            key_id=key_id,
            mode="rotate",
            status=KeyStatus.ACTIVE,
            expires_at=record.expires_at,
            remaining_seconds=self._remaining(record.expires_at, now),
            new_key=plaintext,
            replaced_key_id=replaced_key_id or previous.id,
        )

    def revoke(self, device: Device, *, key_id: Optional[UUID] = None, key: Optional[str] = None, reason: Optional[str] = None) -> RevokeOutcome:
        record = self._load_for_device(device, key_id=key_id, key=key)
        if record.status == KeyStatus.REVOKED:
            return RevokeOutcome(key_id=record.id, revoked_at=record.revoked_at or datetime.now(timezone.utc))
        now = datetime.now(timezone.utc)
        record.status = KeyStatus.REVOKED
        record.revoked_at = now
        record.revoked_reason = reason or "user_revoked"
        self.session.flush()
        self.audit.record(
            "key.revoked",
            actor_type="device",
            actor_id=str(device.id),
            device=device,
            key=record,
            details={"reason": record.revoked_reason},
        )
        self.session.flush()
        return RevokeOutcome(key_id=record.id, revoked_at=now)

    # ------------------------------------------------------------------
    # Administrative operations
    # ------------------------------------------------------------------
    def admin_extend(self, record: Key, hours: int) -> KeySnapshot:
        if record.status != KeyStatus.ACTIVE:
            raise ApiError("KEY_NOT_ACTIVE", detail="Only active keys can be extended")
        if record.expires_at is None:
            raise ApiError("INVALID_KEY", detail="Key has no expiry")
        now = datetime.now(timezone.utc)
        if record.expires_at <= now:
            raise ApiError("KEY_EXPIRED", detail="Key has expired")
        max_total = None
        if record.activated_at is not None:
            max_total = record.activated_at + timedelta(hours=self.settings.max_key_total_hours)
        candidate = now + timedelta(hours=hours)
        if max_total is not None and candidate > max_total:
            candidate = max_total
        if candidate <= record.expires_at:
            raise ApiError("TTL_CAP_REACHED", detail="Key has reached its maximum lifetime")
        record.expires_at = candidate
        self.session.flush()
        return self._snapshot(record)

    def admin_rotate(self, record: Key, ttl: int) -> GeneratedKeyResult:
        device = self.session.get(Device, record.device_id)
        if device is None:
            raise ApiError("DEVICE_NOT_FOUND", detail="Device not found")
        if device.status != DeviceStatus.ACTIVE:
            raise ApiError("DEVICE_REVOKED", detail="Device has been revoked")
        now = datetime.now(timezone.utc)
        record.status = KeyStatus.REVOKED
        record.revoked_at = now
        record.revoked_reason = "admin_rotated"
        self.session.flush()
        plaintext = self._generate_plaintext()
        normalized = self._normalized_plaintext(plaintext)
        key_id = uuid.uuid4()
        new_key = Key(
            id=key_id,
            device_id=device.id,
            key_hash=key_hash(normalized, self.pepper),
            key_prefix=key_prefix(self.format, normalized),
            key_format=self._format_label(),
            status=KeyStatus.ACTIVE,
            created_at=now,
            activated_at=now,
            expires_at=now + timedelta(hours=ttl),
            verify_count=0,
        )
        self.session.add(new_key)
        self.session.flush()
        record.replaced_by_key_id = key_id
        self.audit.record(
            "key.admin_rotated",
            actor_type="admin",
            actor_id=None,
            device=device,
            key=record,
            details={"replacement_key_id": str(key_id), "ttl_hours": ttl},
        )
        self.session.flush()
        return GeneratedKeyResult(
            key=plaintext,
            key_id=key_id,
            status=KeyStatus.ACTIVE,
            format=self.format,
            activated_at=now,
            expires_at=new_key.expires_at,
            prefix=new_key.key_prefix,
        )

    def admin_revoke(self, record: Key, reason: str) -> RevokeOutcome:
        if record.status == KeyStatus.REVOKED:
            return RevokeOutcome(key_id=record.id, revoked_at=record.revoked_at or datetime.now(timezone.utc))
        now = datetime.now(timezone.utc)
        record.status = KeyStatus.REVOKED
        record.revoked_at = now
        record.revoked_reason = reason or "admin_revoked"
        self.session.flush()
        self.audit.record(
            "key.admin_revoked",
            actor_type="admin",
            device=self.session.get(Device, record.device_id),
            key=record,
            details={"reason": record.revoked_reason},
        )
        self.session.flush()
        return RevokeOutcome(key_id=record.id, revoked_at=now)
