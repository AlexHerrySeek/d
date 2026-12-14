"""ECDSA P-256 / Ed25519 helpers used by the protocol.

Device requests use ECDSA over SHA-256 with the IEEE P-1363 encoding
(``r || s``, 64 bytes for P-256).  This encoding is compact, unambiguous and
supported by WebCrypto, CryptoKit, Android Keystore (after DER conversion) and
OpenSSL.  Responses use Ed25519 so verification does not depend on a device
key being present.
"""

from __future__ import annotations

import base64
import hashlib
from dataclasses import dataclass
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, ed25519
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat, load_pem_private_key

from ..errors import ApiError


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(value: str) -> bytes:
    if not isinstance(value, str):
        raise ValueError("base64url value must be a string")
    padding = "=" * (-len(value) % 4)
    try:
        return base64.urlsafe_b64decode(value + padding)
    except (ValueError, TypeError) as exc:
        raise ValueError("invalid base64url value") from exc


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _der_integer(value: int) -> bytes:
    raw = value.to_bytes((value.bit_length() + 7) // 8 or 1, "big")
    if raw[0] & 0x80:
        raw = b"\x00" + raw
    return b"\x02" + bytes([len(raw)]) + raw


def raw_ecdsa_to_der(raw: bytes) -> bytes:
    """Convert an IEEE P-1363 P-256 signature to DER.

    The server accepts only P-1363 on the wire; ``cryptography``'s ECDSA
    verifier expects DER, hence this conversion.  The input is validated to be
    exactly 64 bytes.
    """

    if len(raw) != 64:
        raise ValueError("P-256 P-1363 signature must be 64 bytes")
    r = int.from_bytes(raw[:32], "big")
    s = int.from_bytes(raw[32:], "big")
    if r == 0 or s == 0:
        raise ValueError("ECDSA signature component is zero")
    sequence = _der_integer(r) + _der_integer(s)
    return b"\x30" + bytes([len(sequence)]) + sequence


def der_ecdsa_to_raw(der: bytes) -> bytes:
    """Convert a DER ECDSA signature to P-1363 (used by tests/clients)."""

    r, s = decode_dss_signature(der)
    if r.bit_length() > 256 or s.bit_length() > 256:
        raise ValueError("ECDSA signature is too large for P-256")
    return r.to_bytes(32, "big") + s.to_bytes(32, "big")


def verify_p256_signature(public_key: ec.EllipticCurvePublicKey, signature: bytes, data: bytes) -> None:
    try:
        public_key.verify(raw_ecdsa_to_der(signature), data, ec.ECDSA(hashes.SHA256()))
    except (InvalidSignature, ValueError) as exc:
        raise ApiError("INVALID_SIGNATURE", detail="Request signature is invalid") from exc


def public_key_from_jwk(jwk: dict) -> ec.EllipticCurvePublicKey:
    """Import a P-256 public key from a JWK.

    Private components are rejected.  This function is intentionally strict:
    the server must never accept an arbitrary key type or a private key supplied
    by a client.
    """

    try:
        if jwk.get("kty") != "EC" or jwk.get("crv") != "P-256":
            raise ValueError("unsupported JWK")
        if jwk.get("d") is not None:
            raise ValueError("private key material is not accepted")
        x = b64url_decode(jwk["x"])
        y = b64url_decode(jwk["y"])
        if len(x) != 32 or len(y) != 32:
            raise ValueError("P-256 coordinates must be 32 bytes")
        return ec.EllipticCurvePublicNumbers(
            int.from_bytes(x, "big"), int.from_bytes(y, "big"), ec.SECP256R1()
        ).public_key()
    except (KeyError, TypeError, ValueError) as exc:
        raise ApiError("INVALID_REQUEST", detail="public_key_jwk is not a valid P-256 public key") from exc


def public_key_jwk(public_key: ec.EllipticCurvePublicKey) -> dict[str, str]:
    numbers = public_key.public_numbers()
    x = numbers.x.to_bytes(32, "big")
    y = numbers.y.to_bytes(32, "big")
    return {"kty": "EC", "crv": "P-256", "x": b64url_encode(x), "y": b64url_encode(y)}


def jwk_matches(public_key: ec.EllipticCurvePublicKey, jwk: dict) -> bool:
    try:
        other = public_key_from_jwk(jwk)
    except ApiError:
        return False
    return public_key.public_numbers() == other.public_numbers()


@dataclass(frozen=True)
class Ed25519Signer:
    private_key: ed25519.Ed25519PrivateKey
    key_id: str

    @classmethod
    def from_pem(cls, pem: str, key_id: str) -> "Ed25519Signer":
        try:
            loaded = load_pem_private_key(pem.encode("utf-8"), password=None)
            raw = loaded.private_bytes(
                encoding=Encoding.Raw,
                format=PrivateFormat.Raw,
                encryption_algorithm=NoEncryption(),
            )
            key = ed25519.Ed25519PrivateKey.from_private_bytes(raw)
        except Exception as exc:  # noqa: BLE001 - normalize configuration errors
            raise ValueError("response signing key is not a valid Ed25519 PKCS#8 PEM") from exc
        return cls(private_key=key, key_id=key_id)

    @classmethod
    def generate(cls, key_id: str) -> "Ed25519Signer":
        return cls(private_key=ed25519.Ed25519PrivateKey.generate(), key_id=key_id)

    def sign(self, body: bytes) -> tuple[str, str]:
        signature = self.private_key.sign(body)
        return b64url_encode(signature), self.key_id

    def public_jwk(self) -> dict[str, str]:
        raw = self.private_key.public_key().public_bytes(
            encoding=Encoding.Raw, format=PublicFormat.Raw
        )
        return {
            "kty": "OKP",
            "crv": "Ed25519",
            "kid": self.key_id,
            "x": b64url_encode(raw),
        }

    def verify(self, public_key_raw: bytes, signature: bytes, body: bytes) -> bool:
        try:
            ed25519.Ed25519PublicKey.from_public_bytes(public_key_raw).verify(signature, body)
            return True
        except InvalidSignature:
            return False


def sha256_digest(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


def canonical_request(
    method: str,
    path: str,
    query: str,
    body: bytes,
    timestamp_ms: int,
    nonce: str,
) -> bytes:
    """Canonical string signed by every device request.

    The body is hashed by the client's exact wire bytes; the server hashes the
    received bytes before parsing JSON.  Query strings are signed in their
    original order (clients must not rely on server-side reordering).
    """

    body_hash = sha256_hex(body)
    return (
        "KEYSYSTEM-REQUEST-V1\n"
        f"{method.upper()}\n"
        f"{path}\n"
        f"{query}\n"
        f"{body_hash}\n"
        f"{timestamp_ms}\n"
        f"{nonce}"
    ).encode("utf-8")


def canonical_challenge(challenge: str) -> bytes:
    return f"KEYSYSTEM-CHALLENGE-V1\n{challenge}".encode("ascii")
