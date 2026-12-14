import Foundation
import KeySystemNetwork

/// Public entry point for the iOS SDK.
///
/// ```swift
/// let keySystem = try KeySystem.initialize(
///     baseUrl: "https://api.example.com"
/// )
/// let hwid = try await keySystem.getHWID()
/// let generated = try await keySystem.generateKey()   // plaintext key, shown once
/// let outcome = try await keySystem.verifyKey(generated.key)
/// ```
public final class KeySystem {

    private let api: ApiClient

    private init(api: ApiClient) {
        self.api = api
    }

    /// Create the SDK instance bound to [baseUrl].
    public static func initialize(baseUrl: String) throws -> KeySystem {
        let configuration = try KeySystemConfiguration(baseUrl: baseUrl)
        let api = ApiClient(
            baseUrl: configuration.baseUrl,
            transport: URLSessionTransport(),
            keychain: KeychainStore(),
            hardwareId: { try DeviceIdentity.hardwareId() }
        )
        return KeySystem(api: api)
    }

    /// Stable, non-restricted identifier for this installation. */
    public func getHWID() async throws -> String {
        try DeviceIdentity.hardwareId()
    }

    /// Generate a new key bound to this HWID. The plaintext key is returned once. */
    public func generateKey(
        activate: Bool = true,
        ttlHours: Int? = nil,
        replace: Bool = true
    ) async throws -> GeneratedKey {
        try await api.generateKey(activate: activate, ttlHours: ttlHours, replace: replace)
    }

    /// Activate a previously generated pending key. */
    public func activateKey(_ key: String, ttlHours: Int? = nil) async throws -> KeyStatus {
        try await api.activateKey(key: key, ttlHours: ttlHours)
    }

    /// Ask the server whether [key] is valid for this device. */
    public func verifyKey(_ key: String) async throws -> VerificationResult {
        try await api.verifyKey(key)
    }

    /// Convenience wrapper returning a Boolean. */
    public func isKeyValid(_ key: String) async throws -> Bool {
        try await api.isKeyValid(key)
    }

    /// Current lifecycle state of a key owned by this device. */
    public func status(keyId: String? = nil) async throws -> KeyStatus {
        try await api.status(keyId: keyId)
    }

    /// Extend the TTL or rotate the key. */
    public func refreshKey(
        keyId: String? = nil,
        key: String? = nil,
        mode: RefreshMode = .extend,
        ttlHours: Int? = nil
    ) async throws -> RefreshResult {
        try await api.refreshKey(keyId: keyId, key: key, mode: mode, ttlHours: ttlHours)
    }

    /// Revoke a key. Revocation is final and server-side. */
    public func revokeKey(keyId: String? = nil, key: String? = nil, reason: String? = nil) async throws {
        try await api.revokeKey(keyId: keyId, key: key, reason: reason)
    }
}
