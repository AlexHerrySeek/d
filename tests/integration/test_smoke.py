from __future__ import annotations

from tests.helpers import authenticate_device, register_device, signed_request


def test_health(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_device_authentication_and_key_lifecycle(client):
    registration, private_key, _ = register_device(client)
    assert registration["device_id"]
    token = authenticate_device(client, "android-test-device-0000000001", private_key)
    generated = signed_request(
        client,
        "POST",
        "/api/key/generate",
        private_key,
        token,
        {"activate": True},
    )
    assert generated.status_code == 201, generated.text
    payload = generated.json()
    assert payload["status"] == "active"
    assert payload["key"].count("-") == 3
    key_id = payload["key_id"]

    verified = signed_request(
        client,
        "POST",
        "/api/key/verify",
        private_key,
        token,
        {"key": payload["key"]},
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["valid"] is True

    status = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={key_id}",
    )
    assert status.status_code == 200, status.text
    assert status.json()["status"] == "active"
