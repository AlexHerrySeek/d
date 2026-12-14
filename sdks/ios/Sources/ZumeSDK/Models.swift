import Foundation

/// Platforms accepted by the ZUME API.
public enum ZumePlatform: String, Codable, Sendable {
    case android
    case ios
    case web
}

/// Result of a successful device registration.
public struct RegistrationResult: Codable, Sendable, Equatable {
    public let deviceId: String
    public let deviceToken: String
    public let platform: String
    public let appId: String?
    public let registeredAt: String?

    enum CodingKeys: String, CodingKey {
        case deviceId = "deviceId"
        case deviceToken = "deviceToken"
        case platform
        case appId = "appId"
        case registeredAt = "registeredAt"
    }
}

/// A single checkpoint step returned by the server.
public struct CheckpointStep: Codable, Sendable, Identifiable, Equatable {
    public let id: String
    public let position: Int
    public let name: String
    public let description: String
    public let required: Bool
    public let type: String
    public let config: [String: AnyHashable]?

    enum CodingKeys: String, CodingKey {
        case id, position, name, description, required, type, config
    }

    /// Alias for `position` — prefer `position`.
    public var order: Int { position }
    /// Alias for `name` — prefer `name`.
    public var title: String { name }
}

/// Checkpoint session returned by `/api/checkpoint/create`.
public struct CheckpointSession: Codable, Sendable, Equatable {
    public let sessionId: String
    public let steps: [CheckpointStep]
    public let expiresAt: String
    public let redirectUrl: String

    enum CodingKeys: String, CodingKey {
        case sessionId = "sessionId"
        case steps
        case expiresAt = "expiresAt"
        case redirectUrl = "redirectUrl"
    }
}

/// Checkpoint progress returned by `/api/checkpoint/status`.
public struct CheckpointStatus: Codable, Sendable, Equatable {
    public let sessionId: String
    public let completedCheckpointIds: [String]
    public let pendingCheckpointIds: [String]
    public let expiresAt: String
    public let complete: Bool

    enum CodingKeys: String, CodingKey {
        case sessionId = "sessionId"
        case completedCheckpointIds = "completedCheckpointIds"
        case pendingCheckpointIds = "pendingCheckpointIds"
        case expiresAt = "expiresAt"
        case complete
    }
}

/// Key state returned by `/api/key/status`.
public struct KeyStatus: Codable, Sendable, Equatable {
    public let keyId: String
    public let status: String
    public let keyHint: String?
    public let activatedAt: String?
    public let expiresAt: String?
    public let remainingMs: Int?
    /// Present only while the key is active.
    public let key: String?
}

/// One entry in `/api/key/history`.
public struct KeyHistoryEntry: Codable, Sendable, Identifiable, Equatable {
    public let id: String
    public let keyId: String?
    public let event: String
    public let success: Bool
    public let createdAt: String?
    public let metadata: [String: String]

    enum CodingKeys: String, CodingKey {
        case id
        case keyId = "key_id"
        case event
        case success
        case createdAt = "created_at"
        case metadata
    }
}

/// Result of `activate` or `completeCheckpoints`.
public struct KeyResult: Sendable, Equatable {
    public let key: String
    public let keyId: String?
    public let status: String
    public let expiresAt: String?
    public let remainingMs: Int?
}

/// Result of `refresh`.
public struct KeyRefresh: Sendable, Equatable {
    public let keyId: String
    public let status: String
    public let expiresAt: String?
    public let remainingMs: Int?
}

/// Device record returned by status/verify endpoints.
public struct DeviceStatus: Codable, Sendable, Equatable {
    public let id: String
    public let platform: String
    public let status: String
    public let appId: String?
    public let registeredAt: String?
    public let lastSeenAt: String?
    public let keyBound: Bool

    enum CodingKeys: String, CodingKey {
        case id
        case platform
        case status
        case appId = "appId"
        case registeredAt = "registeredAt"
        case lastSeenAt = "lastSeenAt"
        case keyBound = "keyBound"
    }
}

/// Thrown when the ZUME API returns an error envelope or cannot be reached.
public struct ZumeError: Error, LocalizedError, Sendable {
    public let statusCode: Int
    public let code: String
    public let message: String
    public let details: [String: String]

    public var errorDescription: String? { message }

    public init(statusCode: Int, code: String, message: String, details: [String: String] = [:]) {
        self.statusCode = statusCode
        self.code = code
        self.message = message
        self.details = details
    }
}

/// Thrown when a checkpoint session reports that the device already holds a key.
public struct KeyAlreadyIssued: Error, LocalizedError, Sendable {
    public let key: [String: AnyHashable]
    public var errorDescription: String? { "A key is already issued for this device." }
}
