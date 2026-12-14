"""Response-signing configuration and public-key publication."""

from __future__ import annotations

from ..config import Settings, generate_development_signing_key
from ..crypto.signature import Ed25519Signer


class ResponseSigningService:
    def __init__(self, signer: Ed25519Signer) -> None:
        self.signer = signer

    @classmethod
    def from_settings(cls, settings: Settings) -> "ResponseSigningService":
        pem = settings.signing_key_pem
        if not pem:
            if settings.environment == "production":
                raise ValueError("response signing key is required in production")
            pem = generate_development_signing_key()
            settings.response_signing_private_key_pem = pem
        return cls(Ed25519Signer.from_pem(pem, settings.response_signing_key_id))

    def sign(self, body: bytes) -> tuple[str, str]:
        return self.signer.sign(body)

    def public_jwk(self) -> dict[str, str]:
        return self.signer.public_jwk()
