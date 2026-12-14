from __future__ import annotations

import json

from tests.helpers import authenticate_device, challenge_signature, register_device, signed_request


def test_registration_is_idempotent_for_same_credential(client):
    from tests.helpers import make_keypair

    private_key, jwk = make_keypair()
    first, _, _ = register_device(client, private_key=private_key, jwk=jwk)
    second, _, _ = register_device(client, private_key=private_key, jwk=jwk)
    assert first["device_id"] == second["device_id"]
    assert first["credential_id"] == second["credential_id"]


def test_reinstall_rotates_credential_and_invalidates_old_token(client):
    first, first_key, _ = register_device(client)
    old_token = authenticate_device(client, "android-test-device-0000000001", first_key)
    # Simulate a reinstall: same stable HWID, new device key pair.
    second, second_key, _ = register_device(client)
    assert first["device_id"] == second["device_id"]
    assert first["credential_id"] != second["credential_id"]

    old_request = signed_request(
        client, "GET", "/api/key/status", first_key, old_token
    )
    assert old_request.status_code == 401

    new_token = authenticate_device(client, "android-test-device-0000000001", second_key)
    info = signed_request(client, "GET", "/api/device/info", second_key, new_token)
    assert info.status_code == 200


def test_challenge_is_single_use(client):
    registration, private_key, _ = register_device(client)
    challenge_response = client.post(
        "/api/device/challenge",
        content=json.dumps({"hwid": "android-test-device-0000000001"}, separators=(",", ":")),
        headers={"Content-Type": "application/json"},
    )
    challenge = challenge_response.json()
    body = {
        "hwid": "android-test-device-0000000001",
        "challenge_id": str(challenge["challenge_id"]),
        "challenge": challenge["challenge"],
        "signature": challenge_signature(private_key, challenge["challenge"]),
    }
    payload = json.dumps(body, separators=(",", ":")).encode()
    first = client.post("/api/device/verify", content=payload, headers={"Content-Type": "application/json"})
    assert first.status_code == 200, first.text
    second = client.post("/api/device/verify", content=payload, headers={"Content-Type": "application/json"})
    assert second.status_code == 401
    assert second.json()["code"] == "INVALID_CHALLENGE"


def test_device_not_found(client):
    response = client.post(
        "/api/device/challenge",
        content=json.dumps({"hwid": "missing-device-0000000001"}, separators=(",", ":")),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 404
    assert response.json()["code"] == "DEVICE_NOT_FOUND"
