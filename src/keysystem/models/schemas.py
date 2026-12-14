"""Request and response schemas.

All API models are strict about the fields they expose.  In particular, no
response model contains a server secret, a plaintext key other than the one-time
generation response, or a raw HWID.
"""

from __future__ import annotations

import re
from datetime import datetime
from enum import Enum
from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ..crypto.signature import public_key_from_jwk
from ..errors import ApiError


HWID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{16,128}$")


class KeyState(str, Enum):
    PENDING = "pending"
    ACTIVE = "active"
    EXPIRED = "expired"
    REVOKED = "revoked"


class RefreshMode(str, Enum):
    EXTEND = "extend"
    ROTATE = "rotate"


class Platform(str, Enum):
    ANDROID = "android"
    IOS = "ios"


class DeviceRegistrationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hwid: str = Field(min_length=1, max_length=128)
    platform: Platform
    public_key_jwk: dict[str, Any] = Field(alias="public_key")
    app_id: Optional[UUID] = None
    client_version: Optional[str] = Field(default=None, max_length=64)
    key_algorithm: str = Field(default="ES256", max_length=40)

    @field_validator("hwid")
    @classmethod
    def _validate_hwid(cls, value: str) -> str:
        if not HWID_PATTERN.fullmatch(value):
            raise ValueError("hwid must be 16-128 characters from [A-Za-z0-9_-]")
        return value

    @field_validator("public_key_jwk")
    @classmethod
    def _validate_public_key(cls, value: dict[str, Any]) -> dict[str, Any]:
        try:
            public_key_from_jwk(value)
        except ApiError as exc:
            raise ValueError(exc.detail or "invalid public key") from exc
        if value.get("kty") != "EC" or value.get("crv") != "P-256":
            raise ValueError("only ECDSA P-256 keys are supported")
        return value

    @field_validator("key_algorithm")
    @classmethod
    def _validate_algorithm(cls, value: str) -> str:
        if value != "ES256":
            raise ValueError("only ES256 is supported")
        return value


class DeviceRegistrationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    device_id: UUID
    credential_id: UUID
    app_id: UUID
    platform: Platform
    status: str


class ChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hwid: str = Field(min_length=1, max_length=128)
    app_id: Optional[UUID] = None

    @field_validator("hwid")
    @classmethod
    def _validate_hwid(cls, value: str) -> str:
        if not HWID_PATTERN.fullmatch(value):
            raise ValueError("hwid must be 16-128 characters from [A-Za-z0-9_-]")
        return value


class ChallengeResponse(BaseModel):
    challenge_id: UUID
    challenge: str
    expires_at: datetime
    credential_id: UUID
    signing_input: str


class VerifyChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hwid: str = Field(min_length=1, max_length=128)
    challenge_id: UUID
    challenge: str = Field(min_length=1, max_length=128)
    signature: str = Field(min_length=1, max_length=512)
    app_id: Optional[UUID] = None
    credential_id: Optional[UUID] = None

    @field_validator("hwid")
    @classmethod
    def _validate_hwid(cls, value: str) -> str:
        if not HWID_PATTERN.fullmatch(value):
            raise ValueError("hwid must be 16-128 characters from [A-Za-z0-9_-]")
        return value


class DeviceTokenResponse(BaseModel):
    device_id: UUID
    credential_id: UUID
    token: str
    token_type: Literal["Bearer"] = "Bearer"
    expires_at: datetime


class GenerateKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    activate: bool = True
    ttl_hours: Optional[int] = Field(default=None, ge=1, le=8_760)
    replace: bool = True


class KeyStatusResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    key_id: UUID
    status: KeyState
    key_prefix: str
    format: str
    activated_at: Optional[datetime]
    expires_at: Optional[datetime]
    remaining_seconds: Optional[int]
    revoked_at: Optional[datetime]
    revoked_reason: Optional[str]
    last_verified_at: Optional[datetime]
    verify_count: int


class GenerateKeyResponse(KeyStatusResponse):
    key: str


class ActivateKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1, max_length=256)
    ttl_hours: Optional[int] = Field(default=None, ge=1, le=8_760)


class VerifyKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1, max_length=256)


class VerifyKeyResponse(BaseModel):
    valid: bool
    reason: Optional[str] = None
    key_id: Optional[UUID] = None
    status: Optional[KeyState] = None
    expires_at: Optional[datetime] = None
    remaining_seconds: Optional[int] = None
    key_prefix: Optional[str] = None


class RefreshKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key_id: Optional[UUID] = None
    key: Optional[str] = Field(default=None, max_length=256)
    mode: RefreshMode = RefreshMode.EXTEND
    ttl_hours: Optional[int] = Field(default=None, ge=1, le=8_760)

    @model_validator(mode="after")
    def _at_least_one_identifier(self) -> "RefreshKeyRequest":
        if not self.key_id and not self.key:
            raise ValueError("key_id or key is required")
        if self.key_id and self.key:
            raise ValueError("provide either key_id or key, not both")
        return self


class RefreshKeyResponse(BaseModel):
    key_id: UUID
    mode: RefreshMode
    status: KeyState
    expires_at: datetime
    remaining_seconds: int
    key: Optional[str] = None
    replaced_key_id: Optional[UUID] = None


class RevokeKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key_id: Optional[UUID] = None
    key: Optional[str] = Field(default=None, max_length=256)
    reason: Optional[str] = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _at_least_one_identifier(self) -> "RevokeKeyRequest":
        if not self.key_id and not self.key:
            raise ValueError("key_id or key is required")
        if self.key_id and self.key:
            raise ValueError("provide either key_id or key, not both")
        return self


class RevokeKeyResponse(BaseModel):
    key_id: UUID
    status: Literal["revoked"] = "revoked"
    revoked_at: datetime


class StatusQuery(BaseModel):
    key_id: Optional[UUID] = None


class AuditEventRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_type: str
    actor_type: str
    actor_id: Optional[str]
    device_id: Optional[UUID]
    key_id: Optional[UUID]
    app_id: Optional[UUID]
    ip: Optional[str]
    user_agent: Optional[str]
    request_id: Optional[str]
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


AdminAuditRecord = AuditEventRecord


class AdminKeyRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    device_id: UUID
    app_id: UUID
    key_prefix: str
    status: KeyState
    created_at: datetime
    activated_at: Optional[datetime]
    expires_at: Optional[datetime]
    revoked_at: Optional[datetime]
    last_verified_at: Optional[datetime]
    verify_count: int


class AdminDeviceRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    app_id: UUID
    platform: Platform
    status: str
    hwid_fingerprint: str
    created_at: datetime
    last_seen_at: Optional[datetime]
    revoked_at: Optional[datetime]


class AdminKeyFilter(BaseModel):
    app_id: Optional[UUID] = None
    device_id: Optional[UUID] = None
    status: Optional[KeyState] = None
    limit: int = Field(default=50, ge=1, le=100)
    offset: int = Field(default=0, ge=0)


class AdminAuditQuery(BaseModel):
    event_type: Optional[str] = None
    device_id: Optional[UUID] = None
    key_id: Optional[UUID] = None
    limit: int = Field(default=50, ge=1, le=100)
    offset: int = Field(default=0, ge=0)


class AdminLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)


class AdminKeyRevokeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Optional[str] = Field(default=None, max_length=120)


class AdminKeyExtendRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hours: int = Field(ge=1, le=8_760)


class AdminKeyRotateResponse(BaseModel):
    key_id: UUID
    previous_key_id: UUID
    key: str
    status: Literal["active"] = "active"
    expires_at: datetime


class AdminDeviceRevokeResponse(BaseModel):
    device_id: UUID
    status: Literal["revoked"] = "revoked"
    revoked_key_count: int


class AdminStats(BaseModel):
    total_devices: int
    active_devices: int
    revoked_devices: int
    active_keys: int
    pending_keys: int
    revoked_keys: int
    expired_keys: int
    verifications_24h: int


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "keysystem-api"
    version: str = "1.0.0"


class ErrorResponse(BaseModel):
    type: str
    title: str
    status: int
    code: str
    detail: str
    request_id: Optional[str] = None
