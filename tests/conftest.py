"""Shared pytest fixtures.

When TEST_DATABASE_URL is not set, a disposable PostgreSQL instance is started
with the bundled pgserver test dependency.  CI can instead provide a service
database through TEST_DATABASE_URL.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Iterator

import pytest
from sqlalchemy import text

os.environ.setdefault("KEY_HASH_PEPPER", "test-pepper-0123456789abcdef0123456789abcdef")
os.environ.setdefault("KEY_GROUPS", "4")
os.environ.setdefault("KEY_CHARS_PER_GROUP", "4")
os.environ.setdefault("ENABLE_DEMO_UI", "false")
os.environ.setdefault("ENFORCE_HTTPS", "false")


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    if provided := os.environ.get("TEST_DATABASE_URL"):
        yield provided
        return
    try:
        import pgserver
    except ImportError as exc:  # pragma: no cover
        pytest.skip(f"pgserver is not installed: {exc}")
        return
    pgdata = Path(tempfile.mkdtemp(prefix="keysystem-pg-"))
    server = pgserver.get_server(pgdata, cleanup_mode="delete")
    admin_uri = server.get_uri()
    database_name = "keysystem_test"
    import psycopg

    with psycopg.connect(admin_uri, autocommit=True) as connection:
        connection.execute(
            f'CREATE DATABASE "{database_name}"'
        )
    uri = server.get_uri(database_name)
    try:
        yield uri
    finally:
        server.cleanup()


@pytest.fixture(scope="session")
def migrated_database_url(database_url: str) -> str:
    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    return database_url


@pytest.fixture(scope="session")
def test_settings(migrated_database_url: str):
    from keysystem.config import Settings

    return Settings(
        database_url=migrated_database_url,
        environment="development",
        key_hash_pepper="test-pepper-0123456789abcdef0123456789abcdef",
        key_ttl_hours=24,
        max_key_ttl_hours=168,
        max_key_total_hours=168,
        key_groups=4,
        key_chars_per_group=4,
        enforce_https=False,
        enable_demo_ui=False,
        response_signing_private_key_pem="",
        log_format="text",
    )


@pytest.fixture
def app(test_settings):
    from keysystem.app import create_app

    application = create_app(test_settings)
    try:
        yield application
    finally:
        session = application.state.session_factory()
        try:
            session.execute(
                text(
                    """
                    TRUNCATE TABLE
                        rate_limit_buckets, admin_tokens, admins, api_clients,
                        audit_events, key_verifications, keys, request_nonces,
                        device_tokens, device_challenges, device_credentials,
                        devices CASCADE
                    """
                )
            )
            session.commit()
        except Exception:
            session.rollback()
        finally:
            session.close()
            application.state.engine.dispose()


@pytest.fixture
def client(app):
    from fastapi.testclient import TestClient

    with TestClient(app) as test_client:
        yield test_client
