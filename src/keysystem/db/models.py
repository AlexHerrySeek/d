"""SQLAlchemy ORM models for the KeySystem schema.

The schema intentionally stores no plaintext keys and no raw HWID.  HWIDs are
stored as an application-scoped SHA-256 fingerprint; key values are stored as
HMAC-SHA-256 hashes with a server-side pepper.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from ..config import Settings


class Base(DeclarativeBase):
    pass


class DeviceStatus(str, Enum):
    ACTIVE = "active"
    REVOKED = "revoked"


class KeyStatus(str, Enum):
    PENDING = "pending"
    ACTIVE = "active"
    EXPIRED = "expired"
    REVOKED = "revoked"


class Platform(str, Enum):
    ANDROID = "android"
    IOS = "ios"


class VerificationResult(str, Enum):
    VALID = "valid"
    INVALID = "invalid"


def _enum_values(enum_cls: type[Enum]) -> list[str]:
    return [member.value for member in enum_cls]


def enum_type(name: str, enum_cls: type[Enum]):
    return ENUM(
        *_enum_values(enum_cls),
        name=name,
        python_type=enum_cls,
        values_callable=lambda values: [member.value for member in values],
    )


class App(Base):
    __tablename__ = "apps"

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    devices: Mapped[list["Device"]] = relationship(back_populates="app", cascade="all, delete-orphan")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<App slug={self.slug!r}>"


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (
        UniqueConstraint("app_id", "hwid_hash", name="ux_devices_app_hwid"),
        Index("ix_devices_app_status", "app_id", "status"),
        Index("ix_devices_hwid_hash", "hwid_hash"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    app_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("apps.id", ondelete="CASCADE"), nullable=False)
    hwid_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    platform: Mapped[Platform] = mapped_column(enum_type("platform", Platform), nullable=False)
    status: Mapped[DeviceStatus] = mapped_column(enum_type("device_status", DeviceStatus), nullable=False, default=DeviceStatus.ACTIVE)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    app: Mapped[App] = relationship(back_populates="devices")
    credentials: Mapped[list["DeviceCredential"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )
    keys: Mapped[list["Key"]] = relationship(back_populates="device", cascade="all, delete-orphan")
    challenges: Mapped[list["DeviceChallenge"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )
    tokens: Mapped[list["DeviceToken"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )
    nonces: Mapped[list["RequestNonce"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        platform = getattr(self.platform, "value", self.platform)
        return f"<Device id={self.id!r} platform={platform}>"


class DeviceCredential(Base):
    __tablename__ = "device_credentials"
    __table_args__ = (
        Index(
            "ux_device_credentials_one_active",
            "device_id",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    public_key: Mapped[dict] = mapped_column(JSONB, nullable=False)
    algorithm: Mapped[str] = mapped_column(String(40), nullable=False, default="ES256")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    device: Mapped[Device] = relationship(back_populates="credentials")

    @property
    def active(self) -> bool:
        return self.revoked_at is None


class DeviceChallenge(Base):
    __tablename__ = "device_challenges"
    __table_args__ = (
        Index("ix_device_challenges_device", "device_id"),
        Index("ix_device_challenges_expires", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    credential_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("device_credentials.id", ondelete="CASCADE"), nullable=False
    )
    challenge_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    device: Mapped[Device] = relationship(back_populates="challenges")


class DeviceToken(Base):
    __tablename__ = "device_tokens"
    __table_args__ = (Index("ix_device_tokens_device", "device_id"),)

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    credential_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("device_credentials.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    device: Mapped[Device] = relationship(back_populates="tokens")


class RequestNonce(Base):
    __tablename__ = "request_nonces"
    __table_args__ = (
        UniqueConstraint("device_id", "nonce", name="ux_request_nonces_device_nonce"),
        Index("ix_request_nonces_expires", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    nonce: Mapped[str] = mapped_column(String(128), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    device: Mapped[Device] = relationship(back_populates="nonces")


class Key(Base):
    __tablename__ = "keys"
    __table_args__ = (
        Index(
            "ux_keys_one_active_per_device",
            "device_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
        Index(
            "ux_keys_one_pending_per_device",
            "device_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index("ix_keys_device_status", "device_id", "status"),
        Index("ix_keys_expires_at", "expires_at"),
        CheckConstraint("verify_count >= 0", name="ck_keys_verify_count_nonnegative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    key_format: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[KeyStatus] = mapped_column(enum_type("key_status", KeyStatus), nullable=False, default=KeyStatus.PENDING)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_reason: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verify_count: Mapped[int] = mapped_column(default=0, nullable=False)
    replaced_by_key_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("keys.id", ondelete="SET NULL"), nullable=True
    )

    device: Mapped[Device] = relationship(back_populates="keys")
    verifications: Mapped[list["KeyVerification"]] = relationship(
        back_populates="key", cascade="all, delete-orphan"
    )

    def effective_status(self, now: datetime | None = None) -> KeyStatus:
        now = now or datetime.now().astimezone()
        if (
            self.status == KeyStatus.ACTIVE
            and self.expires_at is not None
            and self.expires_at <= now
        ):
            return KeyStatus.EXPIRED
        return self.status


class KeyVerification(Base):
    __tablename__ = "key_verifications"
    __table_args__ = (
        Index("ix_key_verifications_key_time", "key_id", "verified_at"),
        Index("ix_key_verifications_device_time", "device_id", "verified_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    key_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("keys.id", ondelete="CASCADE"), nullable=False)
    device_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    result: Mapped[VerificationResult] = mapped_column(enum_type("verification_result", VerificationResult), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    key: Mapped[Key] = relationship(back_populates="verifications")


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_events_type_time", "event_type", "created_at"),
        Index("ix_audit_events_device_time", "device_id", "created_at"),
        Index("ix_audit_events_key_time", "key_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    actor_type: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    device_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    key_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    app_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details: Mapped[dict | None] = mapped_column("metadata", JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ApiClient(Base):
    __tablename__ = "api_clients"
    __table_args__ = (Index("ix_api_clients_app", "app_id"),)

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    secret_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    app_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("apps.id", ondelete="SET NULL"), nullable=True)
    scopes: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Admin(Base):
    __tablename__ = "admins"

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    username: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)




class AdminToken(Base):
    __tablename__ = "admin_tokens"
    __table_args__ = (Index("ix_admin_tokens_admin", "admin_id"),)

    id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, primary_key=True)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RateLimitBucket(Base):
    __tablename__ = "rate_limit_buckets"
    __table_args__ = (
        Index("ix_rate_limit_window", "window_start"),
        CheckConstraint("request_count >= 0", name="ck_rate_limit_count_nonnegative"),
    )

    scope: Mapped[str] = mapped_column(String(40), primary_key=True)
    bucket_key: Mapped[str] = mapped_column(String(128), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    request_count: Mapped[int] = mapped_column(nullable=False, default=0)


def ensure_schema(settings: Settings) -> None:
    """Import models so Alembic autogenerate/tests see the full metadata."""

    # Imported for side effects in migration environments.
    del settings
