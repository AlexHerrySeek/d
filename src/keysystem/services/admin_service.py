"""Administrator authentication and key/device administration."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, select

from ..config import Settings
from ..db.models import Admin, AdminToken, AuditEvent, Device, DeviceStatus, Key, KeyStatus
from ..errors import ApiError
from ..models import AdminAuditRecord, AdminAuditQuery, AdminDeviceRecord, AdminKeyFilter, AdminKeyRecord, AdminStats
from ..security.audit import AuditService
from ..security.tokens import hash_token, new_token
from ..security.password import verify_password
from .device_service import DeviceService
from .key_service import KeyService


class AdminService:
    def __init__(self, session, settings: Settings) -> None:
        self.session = session
        self.settings = settings
        self.audit = AuditService(session)
        self.key_service = KeyService(session, settings)
        self.device_service = DeviceService(session, settings)

    def login(self, username: str, password: str) -> str:
        admin = self.session.execute(
            select(Admin).where(Admin.username == username)
        ).scalar_one_or_none()
        if admin is None or not admin.active or not verify_password(password, admin.password_hash):
            raise ApiError("ADMIN_UNAUTHORIZED", detail="Invalid administrator credentials")
        raw_token = new_token()
        token = AdminToken(
            admin_id=admin.id,
            token_hash=hash_token(raw_token),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
            created_at=datetime.now(timezone.utc),
        )
        self.session.add(token)
        admin.last_login_at = datetime.now(timezone.utc)
        self.session.flush()
        self.audit.record(
            "admin.login",
            actor_type="admin",
            actor_id=admin.username,
            details={"username": admin.username},
        )
        self.session.flush()
        return raw_token

    def authenticate(self, token: str) -> Admin:
        if not token:
            raise ApiError("ADMIN_UNAUTHORIZED", detail="Administrator token is required")
        now = datetime.now(timezone.utc)
        row = self.session.execute(
            select(AdminToken, Admin)
            .join(Admin, Admin.id == AdminToken.admin_id)
            .where(
                AdminToken.token_hash == hash_token(token),
                AdminToken.revoked_at.is_(None),
                AdminToken.expires_at > now,
                Admin.active.is_(True),
            )
        ).one_or_none()
        if row is None:
            raise ApiError("ADMIN_UNAUTHORIZED", detail="Invalid or expired administrator token")
        token_row, admin = row
        token_row.last_used_at = now
        admin.last_login_at = now
        self.session.flush()
        return admin

    def logout(self, token: str) -> None:
        token_row = self.session.execute(
            select(AdminToken).where(AdminToken.token_hash == hash_token(token))
        ).scalar_one_or_none()
        if token_row is not None:
            token_row.revoked_at = datetime.now(timezone.utc)
            self.session.flush()

    def list_keys(self, filters: AdminKeyFilter) -> list[AdminKeyRecord]:
        stmt = select(Key).join(Device, Device.id == Key.device_id)
        if filters.app_id is not None:
            stmt = stmt.where(Device.app_id == filters.app_id)
        if filters.device_id is not None:
            stmt = stmt.where(Key.device_id == filters.device_id)
        stmt = stmt.order_by(Key.created_at.desc(), Key.id.desc())
        rows = self.session.execute(stmt).scalars().all()
        now = datetime.now(timezone.utc)
        records: list[AdminKeyRecord] = []
        for row in rows:
            effective = row.effective_status(now)
            if filters.status is not None and effective != filters.status:
                continue
            records.append(
                AdminKeyRecord(
                    id=row.id,
                    device_id=row.device_id,
                    app_id=row.device.app_id,
                    key_prefix=row.key_prefix,
                    status=effective,
                    created_at=row.created_at,
                    activated_at=row.activated_at,
                    expires_at=row.expires_at,
                    revoked_at=row.revoked_at,
                    last_verified_at=row.last_verified_at,
                    verify_count=row.verify_count,
                )
            )
        start = filters.offset
        end = start + filters.limit
        return records[start:end]

    def get_key(self, key_id: UUID) -> Key:
        record = self.session.get(Key, key_id)
        if record is None:
            raise ApiError("KEY_NOT_FOUND", detail="Key not found")
        return record

    def list_devices(self, *, limit: int = 50, offset: int = 0) -> list[AdminDeviceRecord]:
        rows = self.session.execute(
            select(Device)
            .order_by(Device.created_at.desc(), Device.id.desc())
            .offset(offset)
            .limit(limit)
        ).scalars().all()
        return [
            AdminDeviceRecord(
                id=row.id,
                app_id=row.app_id,
                platform=row.platform,
                status=getattr(row.status, "value", row.status),
                hwid_fingerprint=row.hwid_hash[:12],
                created_at=row.created_at,
                last_seen_at=row.last_seen_at,
                revoked_at=row.revoked_at,
            )
            for row in rows
        ]

    def revoke_device(self, device_id: UUID) -> int:
        device = self.session.get(Device, device_id)
        if device is None:
            raise ApiError("DEVICE_NOT_FOUND", detail="Device not found")
        revoked_keys = self.device_service.revoke_device(device)
        self.audit.record(
            "device.admin_revoked",
            actor_type="admin",
            device=device,
            details={"revoked_active_keys": revoked_keys},
        )
        self.session.flush()
        return revoked_keys

    def audit_events(self, query: AdminAuditQuery) -> list[AdminAuditRecord]:
        stmt = select(AuditEvent)
        if query.event_type:
            stmt = stmt.where(AuditEvent.event_type == query.event_type)
        if query.device_id is not None:
            stmt = stmt.where(AuditEvent.device_id == query.device_id)
        if query.key_id is not None:
            stmt = stmt.where(AuditEvent.key_id == query.key_id)
        stmt = stmt.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        rows = self.session.execute(stmt.offset(query.offset).limit(query.limit)).scalars().all()
        return [
            AdminAuditRecord(
                id=row.id,
                event_type=row.event_type,
                actor_type=row.actor_type,
                actor_id=row.actor_id,
                device_id=row.device_id,
                key_id=row.key_id,
                app_id=row.app_id,
                ip=row.ip,
                user_agent=row.user_agent,
                request_id=row.request_id,
                details=row.details or {},
                created_at=row.created_at,
            )
            for row in rows
        ]

    def stats(self) -> AdminStats:
        now = datetime.now(timezone.utc)
        total_devices = int(self.session.scalar(select(func.count(Device.id))) or 0)
        active_devices = int(
            self.session.scalar(
                select(func.count(Device.id)).where(Device.status == DeviceStatus.ACTIVE)
            )
            or 0
        )
        revoked_devices = int(
            self.session.scalar(
                select(func.count(Device.id)).where(Device.status == DeviceStatus.REVOKED)
            )
            or 0
        )
        active_keys = int(
            self.session.scalar(
                select(func.count(Key.id)).where(
                    Key.status == KeyStatus.ACTIVE,
                    Key.expires_at.is_not(None),
                    Key.expires_at > now,
                )
            )
            or 0
        )
        pending_keys = int(
            self.session.scalar(select(func.count(Key.id)).where(Key.status == KeyStatus.PENDING))
            or 0
        )
        revoked_keys = int(
            self.session.scalar(select(func.count(Key.id)).where(Key.status == KeyStatus.REVOKED))
            or 0
        )
        expired_keys = int(
            self.session.scalar(
                select(func.count(Key.id)).where(
                    Key.status == KeyStatus.EXPIRED,
                )
            )
            or 0
        )
        verifications_24h = int(
            self.session.scalar(
                select(func.count(AuditEvent.id)).where(
                    AuditEvent.event_type == "key.verified",
                    AuditEvent.created_at >= now - timedelta(hours=24),
                )
            )
            or 0
        )
        return AdminStats(
            total_devices=total_devices,
            active_devices=active_devices,
            revoked_devices=revoked_devices,
            active_keys=active_keys,
            pending_keys=pending_keys,
            revoked_keys=revoked_keys,
            expired_keys=expired_keys,
            verifications_24h=verifications_24h,
        )
