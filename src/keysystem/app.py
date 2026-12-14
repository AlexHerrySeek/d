"""FastAPI application factory."""

from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from .api.middleware import (
    HTTPSEnforcementMiddleware,
    RequestContextMiddleware,
    ResponseSigningMiddleware,
    SecurityHeadersMiddleware,
)
from .api.routes.admin import router as admin_router
from .api.routes.device import router as device_router
from .api.routes.key import router as key_router
from .api.routes.public import router as public_router
from .config import Settings
from .db.database import create_engine, create_session_factory, health_check
from .errors import ApiError
from .logging_config import configure_logging
from .security.signing import ResponseSigningService


def _problem_response(request: Request, status_code: int, code: str, title: str, detail: str, headers=None):
    payload = {
        "type": f"https://keysystem.local/errors/{code.lower()}",
        "title": title,
        "status": status_code,
        "code": code,
        "detail": detail,
        "request_id": getattr(request.state, "request_id", None),
    }
    return JSONResponse(status_code=status_code, content=payload, headers=headers or {})


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    configure_logging(settings)

    engine = create_engine(settings)
    session_factory = create_session_factory(engine)
    signing_service = ResponseSigningService.from_settings(settings)

    app = FastAPI(
        title="KeySystem API",
        description=(
            "Native HWID Key Authentication API. Device requests are signed with "
            "an ECDSA P-256 key bound to the device credential; key responses are "
            "signed with Ed25519."
        ),
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        contact={"name": "KeySystem", "url": "https://keysystem.local"},
        license_info={"name": "MIT"},
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.signing_service = signing_service
    app.state.health_check = lambda: health_check(engine)
    app.state.demo_enabled = settings.enable_demo_ui

    # Middleware order: request context and security headers wrap response
    # signing; CORS is outermost so browser preflight is answered correctly.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=[
            "X-Key-System-Signature",
            "X-Key-System-Signature-Key-Id",
            "X-Key-System-Response-Signed",
        ],
    )
    app.add_middleware(RequestContextMiddleware, settings=settings)
    app.add_middleware(HTTPSEnforcementMiddleware, settings=settings)
    app.add_middleware(SecurityHeadersMiddleware, settings=settings)
    app.add_middleware(ResponseSigningMiddleware, settings=settings, signing_service=signing_service)

    @app.exception_handler(ApiError)
    async def api_error_handler(request: Request, exc: ApiError):
        return _problem_response(
            request,
            exc.status,
            exc.code,
            exc.title,
            exc.detail,
            exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        return _problem_response(
            request,
            422,
            "INVALID_REQUEST",
            "Request validation failed",
            "One or more request fields are invalid.",
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException):
        if exc.status_code == 404:
            return _problem_response(request, 404, "NOT_FOUND", "Not found", "Resource not found")
        return _problem_response(request, exc.status_code, "INVALID_REQUEST", str(exc.detail), str(exc.detail))

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception):
        logging.getLogger("keysystem.errors").exception(
            "unhandled error",
            extra={"path": request.url.path, "method": request.method},
        )
        return _problem_response(
            request,
            500,
            "INTERNAL_ERROR",
            "Internal server error",
            "An unexpected error occurred.",
        )

    app.include_router(public_router)
    app.include_router(device_router)
    app.include_router(key_router)
    app.include_router(admin_router)

    demo_dir = Path(__file__).resolve().parents[2] / "demo"
    if settings.enable_demo_ui and (demo_dir / "index.html").is_file():
        assets_dir = demo_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/demo/assets", StaticFiles(directory=str(assets_dir)), name="demo-assets")

        @app.get("/demo", include_in_schema=False)
        def demo_index():
            return FileResponse(demo_dir / "index.html")

        @app.get("/demo/admin", include_in_schema=False)
        def demo_admin():
            return FileResponse(demo_dir / "admin.html")

        @app.get("/demo/", include_in_schema=False)
        def demo_redirect():
            return RedirectResponse(url="/demo", status_code=307)

    return app


app = create_app()
