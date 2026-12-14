from __future__ import annotations

from datetime import datetime, timezone
from keysystem.db.models import Admin
from keysystem.security.password import hash_password
from tests.helpers import authenticate_device, register_device, signed_request


def _create_admin(client):
    session = client.app.state.session_factory() if hasattr(client, "app") else None
    # TestClient exposes the underlying app through starlette's test client in
    # this test suite; fall back to a fresh session for clarity.
    if session is None:
        raise RuntimeError("app fixture not available")
    from sqlalchemy import select as sa_select
    existing = session.execute(sa_select(Admin).where(Admin.username == "admin")).scalar_one_or_none()
    if existing is not None:
        existing.password_hash = hash_password("correct horse battery staple")
        existing.active = True
        session.commit()
    else:
        admin = Admin(
            username="admin",
            password_hash=hash_password("correct horse battery staple"),
            display_name="Test admin",
            active=True,
            created_at=datetime.now(timezone.utc),
        )
        session.add(admin)
        session.commit()
    session.close()
    return "admin", "correct horse battery staple"


def test_admin_login_and_key_management(client):
    username, password = _create_admin(client)
    login = client.post("/api/admin/login", json={"username": username, "password": password})
    assert login.status_code == 200, login.text
    token = login.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    registration, private_key, _ = register_device(client)
    device_token = authenticate_device(client, "android-test-device-0000000001", private_key)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, device_token, {"activate": True}
    ).json()
    key_id = generated["key_id"]

    listing = client.get("/api/admin/keys", headers=headers)
    assert listing.status_code == 200, listing.text
    assert any(item["id"] == key_id for item in listing.json())

    detail = client.get(f"/api/admin/keys/{key_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["key_prefix"] == generated["key_prefix"]

    extended = client.post(
        f"/api/admin/keys/{key_id}/extend",
        headers=headers,
        json={"hours": 48},
    )
    assert extended.status_code == 200, extended.text
    assert extended.json()["status"] == "active"

    rotated = client.post(
        f"/api/admin/keys/{key_id}/rotate",
        headers=headers,
        json={"hours": 24},
    )
    assert rotated.status_code == 200, rotated.text
    assert rotated.json()["key"] != generated["key"]
    old_status = client.get(f"/api/admin/keys/{key_id}", headers=headers)
    assert old_status.json()["status"] == "revoked"

    revoked = client.post(
        f"/api/admin/keys/{key_id}/revoke",
        headers=headers,
        json={"reason": "test"},
    )
    assert revoked.status_code == 200, revoked.text

    stats = client.get("/api/admin/stats", headers=headers)
    assert stats.status_code == 200
    assert stats.json()["active_keys"] >= 0

    audit = client.get("/api/admin/audit", headers=headers)
    assert audit.status_code == 200
    assert isinstance(audit.json(), list)

    logout = client.post("/api/admin/logout", headers=headers)
    assert logout.status_code == 204
    after = client.get("/api/admin/keys", headers=headers)
    assert after.status_code == 401


def test_admin_login_rejects_bad_password(client):
    _create_admin(client)
    response = client.post(
        "/api/admin/login", json={"username": "admin", "password": "wrong"}
    )
    assert response.status_code == 401
    assert response.json()["code"] == "ADMIN_UNAUTHORIZED"


def test_admin_device_revocation_revokes_keys(client):
    registration, private_key, _ = register_device(client)
    token = authenticate_device(client, "android-test-device-0000000001", private_key)
    generated = signed_request(
        client, "POST", "/api/key/generate", private_key, token, {"activate": True}
    ).json()
    session = client.app.state.session_factory()
    session.close()

    username, password = _create_admin(client)
    login = client.post("/api/admin/login", json={"username": username, "password": password})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}
    response = client.post(
        f"/api/admin/devices/{registration['device_id']}/revoke", headers=headers
    )
    assert response.status_code == 200, response.text
    assert response.json()["revoked_key_count"] == 1
    status = signed_request(
        client,
        "GET",
        "/api/key/status",
        private_key,
        token,
        query=f"key_id={generated['key_id']}",
    )
    # The device token is invalid after revocation; the key is also revoked.
    assert status.status_code == 401
