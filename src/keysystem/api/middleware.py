"""HTTP middleware: request context, security headers, HTTPS and response signing."""

from __future__ import annotations

import logging
import time
import uuid
from typing import Optional

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response
from starlette.requests import Request
from starlette.types import ASGIApp

from ..config import Settings
from ..errors import ApiError
from ..security.signing import ResponseSigningService


class RequestContextMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        super().__init__(app)
        self.settings = settings

    async def dispatch(self, request, call_next):
        request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        request.state.request_id = request_id
        started = time.perf_counter()
        logger = logging.getLogger("keysystem.request")
        try:
            response = await call_next(request)
            elapsed = (time.perf_counter() - started) * 1000
            logger.info(
                "request completed",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "elapsed_ms": round(elapsed, 2),
                },
            )
            response.headers.setdefault("X-Request-Id", request_id)
            return response
        except ApiError:
            raise
        except Exception:
            logger.exception(
                "request failed",
                extra={"method": request.method, "path": request.url.path},
            )
            raise


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        super().__init__(app)
        self.settings = settings

    async def dispatch(self, request, call_next):
        response: Optional[Response] = None
        try:
            response = await call_next(request)
        finally:
            if response is not None:
                _apply_headers(response, request, self.settings)
        return response


class HTTPSEnforcementMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        super().__init__(app)
        self.settings = settings

    async def dispatch(self, request, call_next):
        if not self.settings.enforce_https:
            return await call_next(request)
        forwarded = request.headers.get("x-forwarded-proto", "")
        scheme = forwarded.split(",")[0].strip() if self.settings.trust_proxy_headers and forwarded else ""
        if scheme != "https" and request.url.scheme != "https":
            url = request.url.replace(scheme="https")
            return Response(status_code=308, headers={"Location": str(url)})
        return await call_next(request)


class ResponseSigningMiddleware(BaseHTTPMiddleware):
    """Sign successful JSON responses for key and admin operations."""

    def __init__(
        self,
        app: ASGIApp,
        settings: Settings,
        signing_service: ResponseSigningService | None = None,
    ) -> None:
        super().__init__(app)
        self.settings = settings
        self.signer = signing_service or ResponseSigningService.from_settings(settings)

    async def dispatch(self, request, call_next):
        response = await call_next(request)
        path = request.url.path
        should_sign = (
            path.startswith("/api/key/")
            or path.startswith("/api/device/verify")
            or path.startswith("/api/admin/")
        ) and 200 <= response.status_code < 300
        if not should_sign:
            return response
        body, streaming = await _response_body(response)
        if not body:
            return response
        if response.headers.get("x-key-system-signature"):
            return response
        try:
            signature, key_id = self.signer.sign(body)
        except Exception:  # noqa: BLE001 - never leak signing internals
            logging.getLogger("keysystem.signing").exception("response signing failed")
            return response
        response.headers["X-Key-System-Response-Signed"] = "true"
        response.headers["X-Key-System-Signature"] = signature
        response.headers["X-Key-System-Signature-Key-Id"] = key_id
        response.headers["X-Key-System-Signature-Algorithm"] = "Ed25519"
        response.headers["Content-Length"] = str(len(body))
        if streaming:
            async def _single_chunk():
                yield body

            response.body_iterator = _single_chunk()
        else:
            response.body = body
        return response


async def _response_body(response) -> tuple[bytes, bool]:
    if hasattr(response, "body"):
        return bytes(response.body or b""), False
    iterator = getattr(response, "body_iterator", None)
    if iterator is None:
        return b"", False
    chunks: list[bytes] = []
    async for chunk in iterator:
        chunks.append(chunk if isinstance(chunk, bytes) else bytes(chunk))
    return b"".join(chunks), True


def _apply_headers(response: Response, request: Request, settings: Settings) -> None:
    path = request.url.path
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    if path.startswith("/demo"):
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
