"""Security and administrative audit events."""

from __future__ import annotations

from typing import Any, Mapping, Optional

from ..db.models import AuditEvent, Device, Key
from ..models import AuditEventRecord


class AuditService:
    def __init__(self, session) -> None:
        self.session = session

    def record(
        self,
        event_type: str,
        *,
        actor_type: str,
        actor_id: Optional[str] = None,
        device: Optional[Device] = None,
        key: Optional[Key] = None,
        app_id: Optional[Any] = None,
        request=None,
        details: Optional[Mapping[str, Any]] = None,
    ) -> AuditEvent:
        event = AuditEvent(
            event_type=event_type,
            actor_type=actor_type,
            actor_id=actor_id,
            device_id=device.id if device is not None else None,
            key_id=key.id if key is not None else None,
            app_id=app_id,
            ip=_client_ip(request),
            user_agent=_user_agent(request),
            request_id=_request_id(request),
            details=dict(details or {}),
        )
        self.session.add(event)
        self.session.flush()
        return event

    def record_model(
        self,
        event_type: str,
        *,
        actor_type: str,
        actor_id: Optional[str] = None,
        device: Optional[Device] = None,
        key: Optional[Key] = None,
        app_id: Optional[Any] = None,
        request=None,
        details: Optional[Mapping[str, Any]] = None,
    ) -> AuditEventRecord:
        event = self.record(
            event_type,
            actor_type=actor_type,
            actor_id=actor_id,
            device=device,
            key=key,
            app_id=app_id,
            request=request,
            details=details,
        )
        return AuditEventRecord.from_orm(event)


def _client_ip(request) -> Optional[str]:
    if request is None:
        return None
    return getattr(request, "client", None) and request.client.host


def _user_agent(request) -> Optional[str]:
    if request is None:
        return None
    value = request.headers.get("user-agent")
    return value[:512] if value else None


def _request_id(request) -> Optional[str]:
    if request is None:
        return None
    return getattr(request.state, "request_id", None)
