import CryptoKit
import Foundation

/// Canonical request signing for device-authenticated API calls.
///
/// The signed string must match `keysystem.crypto.signature.canonical_request`
/// byte for byte:
///
/// `KEYSYSTEM-REQUEST-V1\n{METHOD}\n{PATH}\n{QUERY}\n{SHA256(body) hex}\n{TIMESTAMP_MS}\n{NONCE}`
public enum RequestSigner {

    public static let requestDomain = "KEYSYSTEM-REQUEST-V1"
    public static let challengeDomain = "KEYSYSTEM-CHALLENGE-V1"

    public static func canonicalChallenge(_ challenge: String) -> String {
        "\(challengeDomain)\n\(challenge)"
    }

    public static func canonicalRequest(
        method: String,
        path: String,
        query: String = "",
        body: Data,
        timestampMs: Int64,
        nonce: String
    ) -> String {
        [
            requestDomain,
            method.uppercased(),
            path,
            query,
            KeyCodec.sha256Hex(body),
            String(timestampMs),
            nonce,
        ].joined(separator: "\n")
    }

    /// Sign [canonical] with the device key and return raw 64-byte P-1363 bytes.
    /// */
    public static func sign(canonical: String, privateKey: P256.Signing.PrivateKey) throws -> Data {
        try privateKey.signature(for: Data(canonical.utf8), algorithm: .iecP1363)
    }
}
