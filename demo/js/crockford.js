// Crockford-Base32 key codec used by the demo client.
//
// The alphabet has exactly 32 characters, so every character carries five bits
// of entropy.  The demo generator maps each random byte to `byte & 31`, which is
// unbiased because 256 is a multiple of 32.  The production SDKs use the same
// alphabet and the same whole-byte consumption rule.

export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const KEY_GROUPS = 4;
export const KEY_GROUP_LENGTH = 4;
export const KEY_CHAR_COUNT = KEY_GROUPS * KEY_GROUP_LENGTH;

const SEPARATORS = /[\s-]/g;

export function normalizeKey(value) {
  if (typeof value !== "string") {
    throw new Error("key must be a string");
  }
  const compact = value.toUpperCase().replace(SEPARATORS, "");
  if (compact.length !== KEY_CHAR_COUNT) {
    throw new Error(`key must contain ${KEY_CHAR_COUNT} characters`);
  }
  // Ambiguous characters are rejected instead of silently remapped: a key
  // copied with a typo should fail closed.
  if (/[ILOU]/.test(compact)) {
    throw new Error("key contains ambiguous characters I, L, O or U");
  }
  for (const character of compact) {
    if (!CROCKFORD_ALPHABET.includes(character)) {
      throw new Error("key contains characters outside the Crockford alphabet");
    }
  }
  return compact;
}

export function formatKey(normalized) {
  if (normalized.length !== KEY_CHAR_COUNT) {
    throw new Error("normalized key has an unexpected length");
  }
  const groups = [];
  for (let index = 0; index < KEY_CHAR_COUNT; index += KEY_GROUP_LENGTH) {
    groups.push(normalized.slice(index, index + KEY_GROUP_LENGTH));
  }
  return groups.join("-");
}

export function generateKey() {
  const bytes = new Uint8Array(KEY_CHAR_COUNT);
  crypto.getRandomValues(bytes);
  let normalized = "";
  for (const byte of bytes) {
    normalized += CROCKFORD_ALPHABET[byte & 0x1f];
  }
  return formatKey(normalized);
}

export function keyPrefix(normalized) {
  return normalized.slice(0, KEY_GROUP_LENGTH);
}
