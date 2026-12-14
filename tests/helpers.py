"""Protocol test helpers shared by unit and integration tests."""

from __future__ import annotations

import base64
import json
import os
import time
from typing import Any, Mapping, Optional
from uuid import UUID

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec

from keysystem.crypto.signature import canonical_request, canonical_challenge, der_ecdsa_to_raw


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_keypair() -> tuple[ec.EllipticCurvePrivateKey, dict[str, str]]:
    private_key = ec.generate_private_key(ec.SECP256R1())
    numbers = private_key.public_key().public_numbers()
    jwk = {
        "kty": "EC",
        "crv": "P-256",
        "x": b64url(numbers.x.to_bytes(32, "big")),
        "y": b64url(numbers.y.to_bytes(32, "big")),
    }
    return private_key, jwk


def sign_payload(private_key: ec.EllipticCurvePrivateKey, payload: bytes) -> str:
    der = private_key.sign(payload, ec.ECDSA(hashes.SHA256()))
    return b64url(der_ecdsa_to_raw(der))


def request_signature(
    private_key: ec.EllipticCurvePrivateKey,
    method: str,
    path: str,
    query: str,
    body: bytes,
    timestamp_ms: Optional[int] = None,
    nonce: Optional[str] = None,
) -> dict[str, str]:
    timestamp = str(timestamp_ms if timestamp_ms is not None else int(time.time() * 1000))
    nonce = nonce or b64url(os.urandom(32))
    canonical = canonical_request(method, path, query, body, int(timestamp), nonce)
    return {
        "X-Key-System-Timestamp": timestamp,
        "X-Key-System-Nonce": nonce,
        "X-Key-System-Signature": sign_payload(private_key, canonical),
    }


def challenge_signature(private_key: ec.EllipticCurvePrivateKey, challenge: str) -> str:
    return sign_payload(private_key, canonical_challenge(challenge))


def register_device(
    client,
    hwid: str = "android-test-device-0000000001",
    platform: str = "android",
    app_id: Optional[UUID] = None,
    private_key: Optional[ec.EllipticCurvePrivateKey] = None,
    jwk: Optional[dict[str, str]] = None,
) -> tuple[dict, ec.EllipticCurvePrivateKey, dict[str, str]]:
    if private_key is None or jwk is None:
        private_key, jwk = make_keypair()
    body = json.dumps(
        {
            "hwid": hwid,
            "platform": platform,
            "public_key": jwk,
            "client_version": "test",
        },
        separators=(",", ":"),
    ).encode()
    response = client.post(
        "/api/device/register",
        content=body,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 201, response.text
    return response.json(), private_key, jwk


def authenticate_device(
    client,
    hwid: str,
    private_key: ec.EllipticCurvePrivateKey,
    app_id: Optional[UUID] = None,
) -> str:
    challenge_body = json.dumps({"hwid": hwid}, separators=(",", ":")).encode()
    challenge_response = client.post(
        "/api/device/challenge",
        content=challenge_body,
        headers={"Content-Type": "application/json"},
    )
    assert challenge_response.status_code == 200, challenge_response.text
    challenge = challenge_response.json()
    verify_body = json.dumps(
        {
            "hwid": hwid,
            "challenge_id": str(challenge["challenge_id"]),
            "challenge": challenge["challenge"],
            "signature": challenge_signature(private_key, challenge["challenge"]),
        },
        separators=(",", ":"),
    ).encode()
    verify_response = client.post(
        "/api/device/verify",
        content=verify_body,
        headers={"Content-Type": "application/json"},
    )
    assert verify_response.status_code == 200, verify_response.text
    return verify_response.json()["token"]


def signed_request(
    client,
    method: str,
    path: str,
    private_key: ec.EllipticCurvePrivateKey,
    token: str,
    body: Optional[Mapping[str, Any] | bytes | None] = None,
    query: str = "",
    replay_nonce: Optional[str] = None,
    timestamp_ms: Optional[int] = None,
) -> Any:
    if body is None:
        raw = b""
    elif isinstance(body, bytes):
        raw = body
    else:
        raw = json.dumps(body, separators=(",", ":")).encode()
    headers = request_signature(
        private_key,
        method,
        path,
        query,
        raw,
        timestamp_ms=timestamp_ms,
        nonce=replay_nonce,
    )
    headers["Authorization"] = f"Bearer {token}"
    if raw:
        headers["Content-Type"] = "application/json"
    return client.request(method, path + (("?" + query) if query else ""), content=raw, headers=headers)


def decode_key(key: str, groups: int = 4, chars: int = 4) -> str:
    return key.replace("-", "")
