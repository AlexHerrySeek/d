import CryptoKit
import Foundation

/// Crockford-Base32 key codec shared by the iOS SDK.
///
/// The default format is four groups of four characters (`XXXX-XXXX-XXXX-XXXX`).
/// The alphabet has exactly 32 characters, so each character carries five bits of
/// entropy. The generator draws whole random bytes and maps each byte to
/// `byte & 31`; because 256 is a multiple of 32 the mapping is unbiased.
public enum KeyCodec {

    public static let alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

    /// Validated key geometry. Only the full 32-character alphabet is accepted.
    public struct KeyFormat: Equatable, Sendable {
        public let groups: Int
        public let charsPerGroup: Int

        public init(groups: Int, charsPerGroup: Int) {
            precondition(groups >= 1 && charsPerGroup >= 1, "groups and charsPerGroup must be positive")
            precondition(groups * charsPerGroup <= 128, "key format is too long")
            self.groups = groups
            self.charsPerGroup = charsPerGroup
        }

        public static let `default` = KeyFormat(groups: 4, charsPerGroup: 4)

        public var charCount: Int { groups * charsPerGroup }

        /// Presentation pattern, e.g. `XXXX-XXXX-XXXX-XXXX`.
        public var pattern: String {
            (0..<groups).map { _ in String(repeating: "X", count: charsPerGroup) }.joined(separator: "-")
        }
    }

    /// Generate a uniformly distributed key using `SecRandomCopyBytes`.
    public static func generate(format: KeyFormat = .default) -> String {
        let byteCount = (format.charCount * 5 + 7) / 8
        var bytes = [UInt8](repeating: 0, count: byteCount)
        let status = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
        precondition(status == errSecSuccess, "secure random source unavailable")
        var normalized = ""
        normalized.reserveCapacity(format.charCount)
        for byte in bytes {
            let index = alphabet.index(alphabet.startIndex, offsetBy: Int(byte & 0x1F))
            normalized.append(alphabet[index])
        }
        return formatKey(normalized, format: format)
    }

    /// Canonical uppercase, separator-free form used for hashing and lookups.
    ///
    /// Hyphens and ASCII whitespace are accepted as presentation separators.
    /// Ambiguous characters (I, L, O, U) are rejected rather than remapped: a
    /// key copied with a typo must fail closed.
    public static func normalize(_ value: String, format: KeyFormat = .default) throws -> String {
        let compact = value.uppercased().filter { $0 != "-" && !$0.isWhitespace() }
        guard compact.count == format.charCount else {
            throw KeySystemError.malformedKey("key length does not match the configured format")
        }
        for character in compact {
            if "ILOU".contains(character) {
                throw KeySystemError.malformedKey("key contains ambiguous characters I, L, O or U")
            }
            guard alphabet.contains(character) else {
                throw KeySystemError.malformedKey("key contains characters outside the configured alphabet")
            }
        }
        return compact
    }

    /// Insert presentation separators every `charsPerGroup` characters.
    public static func formatKey(_ normalized: String, format: KeyFormat = .default) -> String {
        precondition(normalized.count == format.charCount, "normalized key length mismatch")
        var result = ""
        var index = normalized.startIndex
        var remaining = format.groups
        while remaining > 0 {
            let end = normalized.index(index, offsetBy: format.charsPerGroup)
            if remaining > 1 { result.append(normalized[index..<end]); result.append("-") }
            else { result.append(normalized[index..<end]) }
            index = end
            remaining -= 1
        }
        return result
    }

    /// Non-secret display prefix, e.g. the first four characters.
    public static func keyPrefix(_ normalized: String, format: KeyFormat = .default) -> String {
        String(normalized.prefix(min(4, format.charsPerGroup)))
    }

    /// Lowercase hex encoding used for canonical request digests.
    public static func sha256Hex(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// HMAC-SHA-256 over the normalized key.
    ///
    /// The server pepper means a stolen database cannot be brute-forced at
    /// useful scale; the plaintext key is never stored.
    public static func keyHash(_ normalizedKey: String, pepper: Data) -> String {
        let message = Data("keysystem-key-v1\u{0}\(normalizedKey)".utf8)
        let mac = HMAC<SHA256>.authenticationCode(for: message, using: SymmetricKey(data: pepper))
        return mac.map { String(format: "%02x", $0) }.joined()
    }
}
