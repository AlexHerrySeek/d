from __future__ import annotations

import pytest

from keysystem.crypto.key_codec import (
    CROCKFORD_ALPHABET,
    KeyFormat,
    generate_key,
    key_hash,
    normalize_key,
)
from keysystem.crypto.signature import (
    Ed25519Signer,
    canonical_challenge,
    canonical_request,
    der_ecdsa_to_raw,
    public_key_jwk,
    raw_ecdsa_to_der,
    verify_p256_signature,
)


def test_alphabet_has_32_unique_characters():
    assert len(CROCKFORD_ALPHABET) == 32
    assert len(set(CROCKFORD_ALPHABET)) == 32
    assert "I" not in CROCKFORD_ALPHABET
    assert "L" not in CROCKFORD_ALPHABET
    assert "O" not in CROCKFORD_ALPHABET
    assert "U" not in CROCKFORD_ALPHABET


def test_generate_key_format_and_uniqueness():
    fmt = KeyFormat(groups=4, chars_per_group=4)
    seen = set()
    for _ in range(100):
        key = generate_key(fmt)
        assert key.count("-") == 3
        assert all(len(group) == 4 for group in key.split("-"))
        normalized = normalize_key(key, fmt)
        assert len(normalized) == 16
        assert normalized == normalized.upper()
        assert normalized not in seen
        seen.add(normalized)
    assert len(seen) == 100


def test_normalize_accepts_separators_and_rejects_ambiguous_characters():
    fmt = KeyFormat(groups=4, chars_per_group=4)
    assert normalize_key("abcd-efgh-jkmn-pqrs", fmt) == "ABCDEFGHJKMNPQRS"
    assert normalize_key("AB CD EF GH JK MN PQ RS", fmt) == "ABCDEFGHJKMNPQRS"
    with pytest.raises(ValueError):
        normalize_key("ABCD-EFGH-IJKL-MNOP", fmt)  # O is not in Crockford alphabet
    with pytest.raises(ValueError):
        normalize_key("ABCD-EFGH-IJKL-MNP", fmt)  # wrong length


def test_key_hash_is_deterministic_and_domain_separated():
    fmt = KeyFormat(groups=4, chars_per_group=4)
    key = generate_key(fmt)
    normalized = normalize_key(key, fmt)
    assert key_hash(normalized, b"pepper") == key_hash(normalized, b"pepper")
    assert key_hash(normalized, b"pepper") != key_hash(normalized, b"other")
    assert key_hash(normalized, b"pepper") != key_hash(normalized + "X", b"pepper")


def test_p1363_round_trip_and_verification():
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    der = private_key.sign(b"payload", ec.ECDSA(hashes.SHA256()))
    raw = der_ecdsa_to_raw(der)
    assert len(raw) == 64
    verify_p256_signature(private_key.public_key(), raw, b"payload")
    with pytest.raises(Exception):
        verify_p256_signature(private_key.public_key(), raw, b"other")


def test_raw_to_der_rejects_bad_length():
    with pytest.raises(ValueError):
        raw_ecdsa_to_der(b"\x01" * 63)


def test_public_key_jwk_round_trip():
    from cryptography.hazmat.primitives.asymmetric import ec

    from keysystem.crypto.signature import public_key_from_jwk

    private_key = ec.generate_private_key(ec.SECP256R1())
    jwk = public_key_jwk(private_key.public_key())
    imported = public_key_from_jwk(jwk)
    assert imported.public_numbers() == private_key.public_key().public_numbers()


def test_canonical_request_is_stable():
    canonical = canonical_request("POST", "/api/key/verify", "a=1", b'{"key":"X"}', 123, "nonce")
    assert canonical.decode() == (
        "KEYSYSTEM-REQUEST-V1\n"
        "POST\n"
        "/api/key/verify\n"
        "a=1\n"
        "170d0aff3dae174d78629113c13639616c9b00589d6c8ddf18e52c0373ab71d3\n"
        "123\nnonce"
    )


def test_challenge_domain_separation():
    assert canonical_challenge("abc").decode() == "KEYSYSTEM-CHALLENGE-V1\nabc"


def test_ed25519_signer_round_trip():
    signer = Ed25519Signer.generate("kid-1")
    body = b'{"valid":true}'
    signature, key_id = signer.sign(body)
    from cryptography.hazmat.primitives.asymmetric import ed25519
    from keysystem.crypto.signature import b64url_decode

    public = ed25519.Ed25519PublicKey.from_public_bytes(b64url_decode(signer.public_jwk()["x"]))
    public.verify(b64url_decode(signature), body)
    assert key_id == "kid-1"
