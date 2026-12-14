import Foundation

/// Wire models mirroring the reference API's JSON contracts.
public enum API {
    public static let defaultAppId = "00000000-0000-0000-0000-000000000001"
}

public struct GeneratedKey: Codable, Sendable, Equatable {
    public let keyId: String
    public let key: String
    public let status: KeyStatusValue
    public let keyPrefix: String
    public let format: String
    public let activatedAt: Date?
    public let expiresAt: Date?
    public let remainingSeconds: Int?

    private enum CodingKeys: String, CodingKey {
        case keyId = "key_id"
        case key
        case status
        case keyPrefix = "key_prefix"
        case format
        case activatedAt = "activated_at"
        case expiresAt = "expires_at"
        case remainingSeconds = "remaining_seconds"
    }
}

public struct KeyStatus: Codable, Sendable, Equatable {
    public let keyId: String
    public let status: KeyStatusValue
    public let keyPrefix: String
    public let format: String
    public let activatedAt: Date?
    public let expiresAt: Date?
    public let remainingSeconds: Int?
    public let revokedAt: Date?
    public let revokedReason: String?
    public let lastVerifiedAt: Date?
    public let verifyCount: Int

    private enum CodingKeys: String, CodingKey {
        case keyId = "key_id"
        case status
        case keyPrefix = "key_prefix"
        case format
        case activatedAt = "activated_at"
        case expiresAt = "expires_at"
        case remainingSeconds = "remaining_seconds"
        case revokedAt = "revoked_at"
        case revokedReason = "revoked_reason"
        case lastVerifiedAt = "last_verified_at"
        case verifyCount = "verify_count"
    }
}

public struct VerificationResult: Codable, Sendable, Equatable {
    public let valid: Bool
    public let reason: String?
    public let keyId: String?
    public let status: KeyStatusValue?
    public let expiresAt: Date?
    public let remainingSeconds: Int?
    public let keyPrefix: String?

    private enum CodingKeys: String, CodingKey {
        case valid
        case reason
        case keyId = "key_id"
        case status
        case expiresAt = "expires_at"
        case remainingSeconds = "remaining_seconds"
        case keyPrefix = "key_prefix"
    }
}

public struct RefreshResult: Codable, Sendable, Equatable {
    public let keyId: String
    public let mode: RefreshMode
    public let status: KeyStatusValue
    public let expiresAt: Date
    public let remainingSeconds: Int
    public let key: String?
    public let replacedKeyId: String?

    private enum CodingKeys: String, CodingKey {
        case keyId = "key_id"
        case mode
        case status
        case expiresAt = "expires_at"
        case remainingSeconds = "remaining_seconds"
        case key
        case replacedKeyId = "replaced_key_id"
    }
}

public enum KeyStatusValue: String, Codable, Sendable, CaseIterable {
    case pending, active, expired, revoked
}

public enum RefreshMode: String, Codable, Sendable {
    case extend, rotate
}
