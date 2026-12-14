"""Application settings and validation.

All secrets are supplied through the environment.  The application deliberately
does not contain development secrets: a missing ``KEY_HASH_PEPPER`` is a hard
startup error because key hashes must be stable across restarts and deployments.
"""

from __future__ import annotations

import base64
import binascii
from pathlib import Path
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from .crypto.key_codec import CROCKFORD_ALPHABET


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    environment: Literal["development", "staging", "production"] = "development"
    database_url: str = "postgresql+psycopg://keysystem:keysystem@localhost:5432/keysystem"
    database_pool_size: int = 5
    database_max_overflow: int = 10
    database_echo: bool = False

    default_app_slug: str = "default"

    # Key policy -----------------------------------------------------------
    key_ttl_hours: int = 24
    max_key_ttl_hours: int = 168
    max_key_total_hours: int = 168
    key_groups: int = 4
    key_chars_per_group: int = 4
    key_alphabet_name: Literal["crockford"] = "crockford"
    key_hash_pepper: str = ""

    # Authentication / replay window --------------------------------------
    device_token_ttl_seconds: int = 43_200
    challenge_ttl_seconds: int = 300
    request_clock_skew_seconds: int = 300
    max_request_body_bytes: int = 1_000_000
    nonce_ttl_seconds: int = 600
    allow_refresh_expired: bool = True

    # Response signing -----------------------------------------------------
    response_signing_private_key_pem: str = ""
    response_signing_private_key_file: str = ""
    response_signing_key_id: str = "rk-2026-01"

    # Transport / browser --------------------------------------------------
    enforce_https: bool = False
    trust_proxy_headers: bool = False
    cors_origins: str = ""
    enable_demo_ui: bool = False

    # Logging --------------------------------------------------------------
    log_level: str = "INFO"
    log_format: Literal["json", "text"] = "json"

    # Rate limits (fixed windows, enforced in PostgreSQL) -----------------
    rate_limit_registrations_per_ip: int = 30
    rate_limit_challenges_per_device: int = 10
    rate_limit_key_verifies_per_device: int = 120
    rate_limit_key_generates_per_device: int = 10
    rate_limit_admin_per_ip: int = 60

    @field_validator("key_hash_pepper")
    @classmethod
    def _validate_pepper(cls, value: str) -> str:
        if not value or len(value) < 32:
            raise ValueError("KEY_HASH_PEPPER must contain at least 32 characters")
        return value

    @field_validator("response_signing_key_id")
    @classmethod
    def _validate_key_id(cls, value: str) -> str:
        if not value or len(value) > 128:
            raise ValueError("RESPONSE_SIGNING_KEY_ID must be 1-128 characters")
        return value

    @field_validator("key_groups", "key_chars_per_group")
    @classmethod
    def _positive_key_shape(cls, value: int) -> int:
        if value < 1 or value > 32:
            raise ValueError("key groups/length must be between 1 and 32")
        return value

    @field_validator("key_ttl_hours", "max_key_ttl_hours", "max_key_total_hours")
    @classmethod
    def _positive_hours(cls, value: int) -> int:
        if not 1 <= value <= 8_760:
            raise ValueError("TTL values must be between 1 and 8760 hours")
        return value

    @model_validator(mode="after")
    def _cross_field_validation(self) -> "Settings":
        if self.max_key_ttl_hours < self.key_ttl_hours:
            raise ValueError("MAX_KEY_TTL_HOURS must be >= KEY_TTL_HOURS")
        if self.max_key_total_hours < self.key_ttl_hours:
            raise ValueError("MAX_KEY_TOTAL_HOURS must be >= KEY_TTL_HOURS")
        if self.device_token_ttl_seconds < 60:
            raise ValueError("DEVICE_TOKEN_TTL_SECONDS must be >= 60")
        if self.challenge_ttl_seconds < 10 or self.challenge_ttl_seconds > 900:
            raise ValueError("CHALLENGE_TTL_SECONDS must be between 10 and 900")
        if self.request_clock_skew_seconds < 10 or self.request_clock_skew_seconds > 900:
            raise ValueError("REQUEST_CLOCK_SKEW_SECONDS must be between 10 and 900")
        if self.nonce_ttl_seconds < self.request_clock_skew_seconds:
            raise ValueError("NONCE_TTL_SECONDS must be >= REQUEST_CLOCK_SKEW_SECONDS")
        if self.environment == "production":
            if not self.enforce_https:
                raise ValueError("ENFORCE_HTTPS must be true when ENVIRONMENT=production")
            if not (self.response_signing_private_key_pem or self.response_signing_private_key_file):
                raise ValueError(
                    "RESPONSE_SIGNING_PRIVATE_KEY_PEM or _FILE is required in production"
                )
        return self

    @property
    def key_format(self) -> tuple[int, int]:
        return self.key_groups, self.key_chars_per_group

    @property
    def key_alphabet(self) -> str:
        if self.key_alphabet_name == "crockford":
            return CROCKFORD_ALPHABET
        raise ValueError("unsupported key alphabet")

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    @property
    def signing_key_pem(self) -> str:
        if self.response_signing_private_key_pem:
            return self.response_signing_private_key_pem
        if self.response_signing_private_key_file:
            path = Path(self.response_signing_private_key_file).expanduser()
            return path.read_text(encoding="utf-8")
        return ""


def _decode_pepper(value: str) -> bytes:
    """Decode a pepper supplied as base64url/hex, or return UTF-8 bytes."""
    raw = value.strip()
    try:
        if raw.startswith("base64:"):
            return base64.urlsafe_b64decode(raw[len("base64:") :] + "=" * (-len(raw) % 4))
        if raw.startswith("hex:"):
            return bytes.fromhex(raw[len("hex:") :])
    except (ValueError, binascii.Error):
        pass
    return raw.encode("utf-8")


# Exposed for crypto code without importing settings.
def pepper_bytes(value: str) -> bytes:
    return _decode_pepper(value)


def generate_development_signing_key() -> str:
    """Generate an ephemeral Ed25519 PKCS#8 PEM (development only)."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    key = Ed25519PrivateKey.generate()
    return key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
