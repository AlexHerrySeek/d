"""Opaque token, nonce and challenge helpers."""

from __future__ import annotations

import base64
import hashlib
import secrets
TOKEN_BYTES = 32
NONCE_BYTES = 32
CHALLENGE_BYTES = 32


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def new_token() -> str:
    return b64url(secrets.token_bytes(TOKEN_BYTES))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def new_nonce() -> str:
    return b64url(secrets.token_bytes(NONCE_BYTES))


def validate_nonce(nonce: str) -> bool:
    if not nonce or len(nonce) > 128:
        return False
    try:
        raw = base64.urlsafe_b64decode(nonce + "=" * (-len(nonce) % 4))
    except (ValueError, TypeError):
        return False
    return len(raw) == NONCE_BYTES


def new_challenge() -> str:
    return b64url(secrets.token_bytes(CHALLENGE_BYTES))


def hash_challenge(challenge: str) -> str:
    return hashlib.sha256(challenge.encode("ascii")).hexdigest()


def safe_compare(left: str, right: str) -> bool:
    return secrets.compare_digest(left.encode("utf-8"), right.encode("utf-8"))
