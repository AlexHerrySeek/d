"""Public discovery, health, configuration and signing-key endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request

from ...config import Settings
from ...models import HealthResponse
from ...security.signing import ResponseSigningService

router = APIRouter(tags=["Public"])


@router.get("/healthz", response_model=HealthResponse)
def healthz() -> HealthResponse:
    return HealthResponse()


@router.get("/readyz", response_model=HealthResponse)
def readyz(request: Request) -> HealthResponse:
    if not request.app.state.health_check():
        from ...errors import ApiError

        raise ApiError("UNAVAILABLE", detail="Database is not ready")
    return HealthResponse()


@router.get("/", include_in_schema=False)
def root(request: Request) -> dict:
    return {
        "service": "keysystem-api",
        "version": "1.0.0",
        "documentation": "/docs",
        "openapi": "/openapi.json",
        "demo": "/demo" if request.app.state.settings.enable_demo_ui else None,
    }


@router.get("/api/public/config", include_in_schema=True)
def public_config(request: Request) -> dict:
    settings: Settings = request.app.state.settings
    groups, chars = settings.key_format
    return {
        "default_app_slug": settings.default_app_slug,
        "key_format": f"{groups}x{chars}-crockford",
        "key_ttl_hours": settings.key_ttl_hours,
        "max_key_ttl_hours": settings.max_key_ttl_hours,
        "demo_ui": settings.enable_demo_ui,
    }


@router.get("/api/keys/public-key")
def public_key(request: Request) -> dict:
    signer: ResponseSigningService = request.app.state.signing_service
    return signer.public_jwk()


@router.get("/.well-known/keysystem/jwks")
def jwks(request: Request) -> dict:
    signer: ResponseSigningService = request.app.state.signing_service
    return {"keys": [signer.public_jwk()]}
