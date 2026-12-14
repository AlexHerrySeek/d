"""RFC 7807 problem details and a small application error type."""

from __future__ import annotations

from typing import Any, Mapping, Optional


ERROR_CATALOG: dict[str, tuple[int, str]] = {
    "INVALID_REQUEST": (400, "Malformed request"),
    "INVALID_KEY": (400, "The key is not valid"),
    "KEY_NOT_FOUND": (404, "Key not found"),
    "KEY_PENDING": (409, "Key has not been activated"),
    "KEY_EXPIRED": (409, "Key has expired"),
    "KEY_REVOKED": (409, "Key has been revoked"),
    "KEY_NOT_BOUND_TO_DEVICE": (403, "Key is not bound to this device"),
    "KEY_NOT_ACTIVE": (409, "Key is not active"),
    "ACTIVE_KEY_EXISTS": (409, "This device already has an active key"),
    "TTL_CAP_REACHED": (409, "The key has reached its maximum lifetime"),
    "DEVICE_REVOKED": (403, "Device has been revoked"),
    "APP_NOT_FOUND": (404, "Application not found"),
    "APP_DISABLED": (403, "Application is disabled"),
    "DEVICE_NOT_FOUND": (404, "Device not found"),
    "DEVICE_CREDENTIAL_INVALID": (401, "Device credential is no longer valid"),
    "INVALID_CHALLENGE": (401, "Challenge is invalid, expired or already used"),
    "INVALID_SIGNATURE": (401, "Request signature is invalid"),
    "REPLAY_DETECTED": (409, "Request nonce has already been used"),
    "TOKEN_INVALID": (401, "Device token is invalid or expired"),
    "UNAUTHORIZED": (401, "Authentication required"),
    "ADMIN_UNAUTHORIZED": (401, "Administrator authentication required"),
    "FORBIDDEN": (403, "Operation is not permitted"),
    "NOT_FOUND": (404, "Resource not found"),
    "RATE_LIMITED": (429, "Rate limit exceeded"),
    "PAYLOAD_TOO_LARGE": (413, "Request body is too large"),
    "INTERNAL_ERROR": (500, "Internal server error"),
    "UNAVAILABLE": (503, "Service temporarily unavailable"),
}


class ApiError(Exception):
    """An expected application error translated to a problem document."""

    def __init__(
        self,
        code: str,
        *,
        status: Optional[int] = None,
        detail: Optional[str] = None,
        headers: Optional[Mapping[str, str]] = None,
        extra: Optional[Mapping[str, Any]] = None,
    ) -> None:
        default_status, title = ERROR_CATALOG.get(code, (500, "Unexpected error"))
        self.code = code
        self.status = status or default_status
        self.title = title
        self.detail = detail or title
        self.headers = dict(headers or {})
        self.extra = dict(extra or {})
        super().__init__(self.detail)

    def as_problem(self) -> dict[str, Any]:
        return {
            "type": f"https://keysystem.local/errors/{self.code.lower()}",
            "title": self.title,
            "status": self.status,
            "code": self.code,
            "detail": self.detail,
            "request_id": self.extra.get("request_id"),
            **(
                {"retry_after": self.extra["retry_after"]}
                if self.extra.get("retry_after") is not None
                else {}
            ),
        }
