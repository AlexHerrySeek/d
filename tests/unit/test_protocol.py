from __future__ import annotations

import pytest

from keysystem.config import Settings
from keysystem.crypto.key_codec import KeyFormat


def test_settings_requires_pepper(monkeypatch):
    monkeypatch.delenv("KEY_HASH_PEPPER", raising=False)
    with pytest.raises(Exception):
        Settings(_env_file=None)


def test_settings_validates_key_shape(monkeypatch):
    monkeypatch.setenv("KEY_HASH_PEPPER", "x" * 32)
    with pytest.raises(Exception):
        Settings(_env_file=None, key_groups=0)
    with pytest.raises(Exception):
        Settings(_env_file=None, max_key_ttl_hours=1, key_ttl_hours=24)


def test_key_format_too_long():
    with pytest.raises(ValueError):
        KeyFormat(groups=32, chars_per_group=32)


def test_key_format_requires_32_char_alphabet():
    with pytest.raises(ValueError):
        KeyFormat(groups=2, chars_per_group=2, alphabet="abc")
