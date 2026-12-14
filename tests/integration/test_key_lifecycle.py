from __future__ import annotations

from tests.helpers import authenticate_device, register_device, signed_request


def _authenticated(client):
    registration, private_key, _ = register_device(client)
    token = authenticate_device(client, "android-test-device-0000000001", private_key)
    return registration, private_key, token


def test_generate_activate_verify_status(client):
    _, private_key, token = _authenticated(client)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    )
    assert generated.status_code == 201, generated.text
    payload = generated.json()
    assert payload["status"] == "active"
    assert payload["key"].count("-") == 3
    assert payload["remaining_seconds"] > 23 * 60 * 60
    assert payload["expires_at"] is not None

    verified = signed_request(
        client, "POST", "/api/key/verify", private_key, token, {"key": payload["key"]}
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["valid"] is True
    assert verified.json()["key_id"] == payload["key_id"]

    status = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={payload['key_id']}",
    )
    assert status.status_code == 200, status.text
    assert status.json()["status"] == "active"
    assert status.json()["verify_count"] >= 1


def test_pending_key_must_be_activated(client):
    _, private_key, token = _authenticated(client)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": False}
    )
    assert generated.status_code == 201, generated.text
    payload = generated.json()
    assert payload["status"] == "pending"
    assert payload["expires_at"] is None
    key = payload["key"]

    pending_status = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={payload['key_id']}",
    )
    assert pending_status.json()["status"] == "pending"

    activated = signed_request(
        client, "POST", "/api/key/activate", private_key, token, {"key": key}
    )
    assert activated.status_code == 200, activated.text
    assert activated.json()["status"] == "active"
    assert activated.json()["expires_at"] is not None

    verified = signed_request(
        client, "POST", "/api/key/verify", private_key, token, {"key": key}
    )
    assert verified.json()["valid"] is True


def test_only_one_active_key_per_device(client):
    _, private_key, token = _authenticated(client)
    first = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    second = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    assert second["status"] == "active"
    old = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={first['key_id']}",
    )
    assert old.json()["status"] == "revoked"
    active = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={second['key_id']}",
    )
    assert active.json()["status"] == "active"


def test_revoke_and_refresh(client):
    _, private_key, token = _authenticated(client)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    key = generated["key"]
    key_id = generated["key_id"]

    revoked = signed_request(
        client,
        "POST",
        "/api/key/revoke",
        private_key,
        token,
        {"key_id": key_id, "reason": "test"},
    )
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["status"] == "revoked"
    invalid = signed_request(
        client, "POST", "/api/key/verify", private_key, token, {"key": key}
    )
    assert invalid.json()["valid"] is False

    # Generate a fresh key and extend it.
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    before = generated["expires_at"]
    refreshed = signed_request(
        client,
        "POST",
        "/api/key/refresh",
        private_key,
        token,
        {"key_id": generated["key_id"], "mode": "extend"},
    )
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["expires_at"] > before
    rotated = signed_request(
        client,
        "POST",
        "/api/key/refresh",
        private_key,
        token,
        {"key_id": generated["key_id"], "mode": "rotate"},
    )
    assert rotated.status_code == 200, rotated.text
    assert rotated.json()["key"] is not None
    assert rotated.json()["key"] != generated["key"]


def test_key_cannot_be_used_on_another_device(client):
    _, private_key, token = _authenticated(client)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    _, other_key, _ = register_device(
        client, hwid="android-other-device-0000000001"
    )
    other_token = authenticate_device(client, "android-other-device-0000000001", other_key)
    cross = signed_request(
        client, "POST", "/api/key/verify", other_key, other_token, {"key": generated["key"]}
    )
    assert cross.status_code == 200
    assert cross.json()["valid"] is False


def test_replay_is_rejected(client):
    _, private_key, token = _authenticated(client)
    nonce = "A" * 43
    first = signed_request(
        client,
        "POST",
        "/api/key/verify",
        private_key,
        token,
        {"key": "ABCD-EFGH-JKMN-PQRS"},
        replay_nonce=nonce,
    )
    # The key is invalid, but the nonce is consumed before/after signature checks.
    assert first.status_code == 200
    second = signed_request(
        client,
        "POST",
        "/api/key/verify",
        private_key,
        token,
        {"key": "ABCD-EFGH-JKMN-PQRS"},
        replay_nonce=nonce,
    )
    assert second.status_code == 409
    assert second.json()["code"] == "REPLAY_DETECTED"


def test_clock_skew_is_rejected(client):
    _, private_key, token = _authenticated(client)
    response = signed_request(
        client,
        "POST",
        "/api/key/verify",
        private_key,
        token,
        {"key": "ABCD-EFGH-JKMN-PQRS"},
        timestamp_ms=1,
    )
    assert response.status_code == 401
    assert response.json()["code"] == "INVALID_SIGNATURE"


def test_response_signature_is_present_and_valid(client):
    from cryptography.hazmat.primitives.asymmetric import ed25519

    from keysystem.crypto.signature import b64url_decode

    _, private_key, token = _authenticated(client)
    response = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    )
    assert response.status_code == 201
    assert response.headers["x-key-system-response-signed"] == "true"
    public_jwk = client.get("/api/keys/public-key").json()
    public_key = ed25519.Ed25519PublicKey.from_public_bytes(
        b64url_decode(public_jwk["x"])
    )
    public_key.verify(
        b64url_decode(response.headers["x-key-system-signature"]),
        response.content,
    )
