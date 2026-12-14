"""Operational command-line interface.

Examples
--------
python -m keysystem.cli init-db
python -m keysystem.cli create-admin --username admin
python -m keysystem.cli create-client --app-slug default --scopes keys:read
python -m keysystem.cli expire-keys
"""

from __future__ import annotations

import argparse
import getpass
import secrets
import sys
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select

from .config import Settings
from .crypto.signature import b64url_encode
from .db.database import create_engine, create_session_factory
from .db.models import Admin, ApiClient, App, Device, Key
from .security.password import hash_password
from .services.device_service import DeviceService
from .security.tokens import new_token


def _session(settings: Settings):
    engine = create_engine(settings)
    return engine, create_session_factory(engine)()


def _commit(session) -> None:
    session.commit()


def init_db(settings: Settings) -> None:
    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(config, "head")
    print("Database schema is up to date.")


def ensure_default_app(settings: Settings) -> None:
    engine, session = _session(settings)
    try:
        app = session.execute(
            select(App).where(App.slug == settings.default_app_slug)
        ).scalar_one_or_none()
        if app is None:
            app = App(name="Default application", slug=settings.default_app_slug, active=True)
            session.add(app)
            session.commit()
            print(f"Created application {app.slug!r} ({app.id})")
        else:
            print(f"Application {app.slug!r} already exists ({app.id})")
    finally:
        session.close()
        engine.dispose()


def create_admin(settings: Settings, username: str, password: str | None) -> None:
    if not password:
        password = getpass.getpass("Admin password: ")
        confirmation = getpass.getpass("Confirm password: ")
        if password != confirmation:
            raise SystemExit("Passwords do not match")
    engine, session = _session(settings)
    try:
        existing = session.execute(select(Admin).where(Admin.username == username)).scalar_one_or_none()
        if existing is not None:
            raise SystemExit(f"Administrator {username!r} already exists")
        admin = Admin(
            username=username,
            password_hash=hash_password(password),
            display_name=username,
            active=True,
            created_at=datetime.now(timezone.utc),
        )
        session.add(admin)
        session.commit()
        print(f"Created administrator {username!r}")
    finally:
        session.close()
        engine.dispose()


def create_app_command(settings: Settings, slug: str, name: str) -> None:
    engine, session = _session(settings)
    try:
        existing = session.execute(select(App).where(App.slug == slug)).scalar_one_or_none()
        if existing is not None:
            raise SystemExit(f"Application slug {slug!r} already exists")
        app = App(name=name, slug=slug, active=True, created_at=datetime.now(timezone.utc))
        session.add(app)
        session.commit()
        print(f"Created application {slug!r} ({app.id})")
    finally:
        session.close()
        engine.dispose()


def create_client(settings: Settings, app_slug: str, scopes: list[str]) -> None:
    engine, session = _session(settings)
    try:
        app = session.execute(select(App).where(App.slug == app_slug)).scalar_one_or_none()
        if app is None:
            raise SystemExit(f"Application slug {app_slug!r} not found")
        client_id = b64url_encode(secrets.token_bytes(16))
        secret = new_token()
        client = ApiClient(
            client_id=client_id,
            secret_hash=hash_password(secret),
            app_id=app.id,
            scopes=scopes,
            active=True,
            created_at=datetime.now(timezone.utc),
        )
        session.add(client)
        session.commit()
        print(f"client_id={client_id}")
        print(f"client_secret={secret}")
        print("Store the secret now; it is not recoverable.")
    finally:
        session.close()
        engine.dispose()


def expire_keys(settings: Settings) -> None:
    engine, session = _session(settings)
    try:
        count = DeviceService(session, settings).mark_expired_keys()
        session.commit()
        print(f"Marked {count} key(s) as expired.")
    finally:
        session.close()
        engine.dispose()


def revoke_device(settings: Settings, device_id: str) -> None:
    engine, session = _session(settings)
    try:
        device = session.get(Device, UUID(device_id))
        if device is None:
            raise SystemExit("Device not found")
        count = DeviceService(session, settings).revoke_device(device)
        session.commit()
        print(f"Revoked device {device_id}; {count} active key(s) revoked.")
    finally:
        session.close()
        engine.dispose()


def list_keys(settings: Settings, limit: int = 20) -> None:
    engine, session = _session(settings)
    try:
        rows = session.execute(
            select(Key).order_by(Key.created_at.desc()).limit(limit)
        ).scalars().all()
        if not rows:
            print("No keys.")
            return
        for row in rows:
            status_value = getattr(row.status, "value", row.status)
            print(
                f"{row.id} device={row.device_id} status={status_value} "
                f"prefix={row.key_prefix} expires={row.expires_at}"
            )
    finally:
        session.close()
        engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="keysystem")
    parser.add_argument("--env-file", default=".env")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("init-db")
    sub.add_parser("ensure-default-app")
    sub.add_parser("expire-keys")
    sub.add_parser("list-keys")

    admin_parser = sub.add_parser("create-admin")
    admin_parser.add_argument("--username", required=True)
    admin_parser.add_argument("--password", default=None)

    app_parser = sub.add_parser("create-app")
    app_parser.add_argument("--slug", required=True)
    app_parser.add_argument("--name", required=True)

    client_parser = sub.add_parser("create-client")
    client_parser.add_argument("--app-slug", required=True)
    client_parser.add_argument("--scopes", default="keys:read")

    revoke_parser = sub.add_parser("revoke-device")
    revoke_parser.add_argument("--device-id", required=True)

    args = parser.parse_args(argv)
    settings = Settings(_env_file=args.env_file)

    try:
        if args.command == "init-db":
            init_db(settings)
        elif args.command == "ensure-default-app":
            ensure_default_app(settings)
        elif args.command == "expire-keys":
            expire_keys(settings)
        elif args.command == "list-keys":
            list_keys(settings)
        elif args.command == "create-admin":
            create_admin(settings, args.username, args.password)
        elif args.command == "create-app":
            create_app_command(settings, args.slug, args.name)
        elif args.command == "create-client":
            create_client(settings, args.app_slug, [item.strip() for item in args.scopes.split(",") if item.strip()])
        elif args.command == "revoke-device":
            revoke_device(settings, args.device_id)
        else:  # pragma: no cover
            parser.error(f"Unknown command: {args.command}")
    except (ValueError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())