"""Secure key generation, formatting and normalization.

The default format is four Crockford-Base32 groups (``XXXX-XXXX-XXXX-XXXX``).
Crockford-Base32 has a 32-character alphabet, so every character carries exactly
five bits of entropy.  The generator consumes whole bytes and emits five-bit
groups; no modulo reduction is used, which avoids modulo bias.
"""

from __future__ import annotations

import hmac
import secrets
from dataclasses import dataclass

CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
assert len(CROCKFORD_ALPHABET) == 32
assert len(set(CROCKFORD_ALPHABET)) == 32


@dataclass(frozen=True)
class KeyFormat:
    groups: int
    chars_per_group: int
    alphabet: str = CROCKFORD_ALPHABET

    def __post_init__(self) -> None:
        if self.groups < 1 or self.chars_per_group < 1:
            raise ValueError("groups and chars_per_group must be positive")
        if len(self.alphabet) != 32 or len(set(self.alphabet)) != 32:
            raise ValueError("key alphabet must contain exactly 32 unique characters")
        if self.groups * self.chars_per_group > 128:
            raise ValueError("key format is too long")

    @property
    def char_count(self) -> int:
        return self.groups * self.chars_per_group

    @property
    def pattern(self) -> str:
        return "-".join(["X" * self.chars_per_group] * self.groups)

    @classmethod
    def from_settings(cls, groups: int, chars_per_group: int) -> "KeyFormat":
        return cls(groups=groups, chars_per_group=chars_per_group)


def generate_key(format: KeyFormat) -> str:
    """Return a freshly generated, formatted key.

    ``secrets.token_bytes`` is used for all randomness.  The bit stream is
    consumed as five-bit values; because the alphabet size is exactly 2**5 the
    mapping is unbiased.
    """

    char_count = format.char_count
    byte_count = (char_count * 5 + 7) // 8
    raw = secrets.token_bytes(byte_count)
    bits = 0
    buffer = 0
    chars: list[str] = []
    for byte in raw:
        buffer = (buffer << 8) | byte
        bits += 8
        while bits >= 5:
            bits -= 5
            chars.append(format.alphabet[(buffer >> bits) & 0x1F])
            buffer &= (1 << bits) - 1
    if len(chars) != char_count:  # pragma: no cover - arithmetic invariant
        raise RuntimeError("key bit stream produced an unexpected length")
    normalized = "".join(chars)
    return format_key(normalized, format)


def format_key(normalized: str, format: KeyFormat) -> str:
    if len(normalized) != format.char_count:
        raise ValueError("normalized key length does not match the configured format")
    chunks = [
        normalized[index : index + format.chars_per_group]
        for index in range(0, len(normalized), format.chars_per_group)
    ]
    return "-".join(chunks)


def normalize_key(value: str, format: KeyFormat) -> str:
    """Normalize user input and return the canonical uppercase form.

    Hyphens and ASCII whitespace are accepted as presentation separators.
    Ambiguous Crockford characters (I, L, O, U) are intentionally rejected
    rather than silently mapped; a key copied with a typo should fail closed.
    """

    if not isinstance(value, str):
        raise ValueError("key must be a string")
    compact = "".join(ch for ch in value.upper() if not ch.isspace() and ch != "-")
    if len(compact) != format.char_count:
        raise ValueError("key length does not match the configured format")
    if any(ch not in format.alphabet for ch in compact):
        raise ValueError("key contains characters outside the configured alphabet")
    return compact


def key_hash(normalized_key: str, pepper: bytes) -> str:
    """HMAC-SHA-256 of the normalized key.

    The server pepper prevents an attacker who obtains a database dump from
    brute-forcing an 80-bit key offline at useful scale.  The plaintext key is
    never stored.
    """

    message = b"keysystem-key-v1\x00" + normalized_key.encode("ascii")
    return hmac.new(pepper, message, "sha256").hexdigest()


def key_prefix(format: KeyFormat, normalized_key: str) -> str:
    """A non-secret display prefix, e.g. the first four characters."""

    return normalized_key[: min(4, format.chars_per_group)]


def constant_time_equal(left: str, right: str) -> bool:
    return hmac.compare_digest(left.encode("ascii"), right.encode("ascii"))
