import Foundation

/// Typed client for the ZUME HWID key system.
///
/// The client never performs key checks locally: expiry, revocation and
/// checkpoint completion are always enforced by the server.
public final class ZumeClient {
    private let baseURL: URL
    private let appId: String?
    private let platform: ZumePlatform
    private let transport: ZumeTransport
    private let tokenStore: TokenStoring

    public init(
        baseURL: URL,
        appId: String? = nil,
        platform: ZumePlatform = .ios,
        tokenStore: TokenStoring = InMemoryTokenStore()
    ) {
        self.baseURL = baseURL
        self.appId = appId
        self.platform = platform
        self.transport = ZumeTransport(baseURL: baseURL)
        self.tokenStore = tokenStore
    }

    public var deviceToken: String? { tokenStore.read() }

    // MARK: - Registration

    /// Registers (or re-verifies) this device. `deviceToken` is returned only
    /// when the device is created; otherwise the existing token is retained.
    public func register(
        deviceId: String,
        hwid: String,
        appId: String? = nil,
        clientVersion: String? = nil
    ) async throws -> RegistrationResult {
        var payload: [String: Any] = [
            "deviceId": deviceId,
            "hwid": hwid,
            "platform": platform.rawValue,
        ]
        if let appId { payload["appId"] = appId }
        if let clientVersion { payload["clientVersion"] = clientVersion }

        let response = try await transport.request(method: "POST", path: "/api/device/register", body: payload)
        let json = try Self.object(from: response)
        if let token = json["deviceToken"] as? String { tokenStore.write(token) }
        return RegistrationResult(
            deviceId: (json["deviceId"] as? String) ?? deviceId,
            deviceToken: token ?? tokenStore.read() ?? "",
            platform: (json["platform"] as? String) ?? platform.rawValue,
            appId: appId ?? ((json["app"] as? [String: AnyHashable])?["id"] as? String),
            registeredAt: json["registeredAt"] as? String
        )
    }

    // MARK: - Checkpoints

    /// Starts a checkpoint session. Throws `KeyAlreadyIssued` when the device
    /// already holds a valid key.
    public func createCheckpointSession(deviceId: String, appId: String? = nil) async throws -> CheckpointSession {
        var payload: [String: Any] = ["deviceId": deviceId]
        if let appId { payload["appId"] = appId }
        let response = try await transport.request(method: "POST", path: "/api/checkpoint/create", body: payload)
        let json = try Self.object(from: response)
        if json["alreadyHasKey"] as? Bool == true {
            let key = (json["key"] as? [String: AnyHashable]) ?? [:]
            throw KeyAlreadyIssued(key: key)
        }
        let steps = (json["steps"] as? [[String: AnyHashable]] ?? []).map { raw in
            CheckpointStep(
                id: raw["id"] as? String ?? "",
                position: raw["position"] as? Int ?? (raw["order"] as? Int ?? 0),
                name: (raw["name"] as? String) ?? (raw["title"] as? String) ?? "",
                description: raw["description"] as? String ?? "",
                required: raw["required"] as? Bool ?? true,
                type: raw["type"] as? String ?? "confirm",
                config: raw["config"] as? [String: AnyHashable]
            )
        }
        return CheckpointSession(
            sessionId: json["sessionId"] as? String ?? "",
            steps: steps,
            expiresAt: json["expiresAt"] as? String ?? "",
            redirectUrl: json["redirectUrl"] as? String ?? ""
        )
    }

    /// Completes every required step and returns the activated key once.
    public func completeCheckpoints(sessionId: String, deviceId: String, clientNonce: String? = nil) async throws -> KeyResult {
        var payload: [String: Any] = ["sessionId": sessionId, "deviceId": deviceId]
        if let clientNonce { payload["clientNonce"] = clientNonce }
        let response = try await transport.request(method: "POST", path: "/api/checkpoint/complete", body: payload)
        let json = try Self.object(from: response)
        if let key = json["key"] as? String {
            return KeyResult(
                key: key,
                keyId: json["keyId"] as? String,
                status: (json["keyStatus"] as? String) ?? "active",
                expiresAt: json["expiresAt"] as? String,
                remainingMs: json["remainingMs"] as? Int
            )
        }
        // Completion confirms the checkpoint but returns no plaintext; the
        // active key is read back from the status endpoint.
        let status = try await keyStatus(deviceId: deviceId)
        guard let material = status.key else {
            throw ZumeError(statusCode: 500, code: "MISSING_KEY", message: "The server completed checkpoints without a key.")
        }
        return KeyResult(
            key: material,
            keyId: status.keyId.isEmpty ? json["keyId"] : status.keyId,
            status: status.status,
            expiresAt: status.expiresAt,
            remainingMs: status.remainingMs
        )
    }

    // MARK: - Key lifecycle

    public func keyStatus(deviceId: String) async throws -> KeyStatus {
        let query = URLComponents(url: baseURL.appendingPathComponent("/api/key/status"), resolvingAgainstBaseURL: false)?
            .queryItems = [URLQueryItem(name: "deviceId", value: deviceId)]
        guard let url = query?.url else { throw ZumeTransportError.invalidURL }
        let response = try await transport.request(method: "GET", path: url.absoluteString)
        let json = try Self.object(from: response)
        return KeyStatus(
            keyId: json["keyId"] as? String ?? "",
            status: json["status"] as? String ?? "pending",
            keyHint: json["keyHint"] as? String,
            activatedAt: json["activatedAt"] as? String,
            expiresAt: json["expiresAt"] as? String,
            remainingMs: json["remainingMs"] as? Int,
            key: json["key"] as? String
        )
    }

    public func activateKey(key: String, deviceId: String) async throws -> KeyResult {
        let response = try await transport.request(
            method: "POST",
            path: "/api/key/activate",
            body: ["key": key, "deviceId": deviceId]
        )
        let json = try Self.object(from: response)
        return KeyResult(
            key: key,
            keyId: json["keyId"] as? String,
            status: json["status"] as? String ?? "active",
            expiresAt: json["expiresAt"] as? String,
            remainingMs: json["remainingMs"] as? Int
        )
    }

    public func refreshKey(key: String, deviceId: String, reason: String? = nil) async throws -> KeyRefresh {
        var payload: [String: Any] = ["key": key, "deviceId": deviceId]
        if let reason { payload["reason"] = reason }
        let response = try await transport.request(method: "POST", path: "/api/key/refresh", body: payload)
        let json = try Self.object(from: response)
        return KeyRefresh(
            keyId: json["keyId"] as? String ?? "",
            status: json["status"] as? String ?? "active",
            expiresAt: json["expiresAt"] as? String,
            remainingMs: json["remainingMs"] as? Int
        )
    }

    public func revokeKey(deviceId: String, reason: String? = nil) async throws {
        var payload: [String: Any] = ["deviceId": deviceId]
        if let reason { payload["reason"] = reason }
        _ = try await transport.request(method: "POST", path: "/api/key/revoke", body: payload)
    }

    public func verifyKey(key: String, deviceId: String) async throws -> Bool {
        let response = try await transport.request(
            method: "POST",
            path: "/api/key/verify",
            body: ["key": key, "deviceId": deviceId]
        )
        let json = try Self.object(from: response)
        return json["valid"] as? Bool ?? false
    }

    public func keyHistory(deviceId: String, limit: Int = 25) async throws -> [KeyHistoryEntry] {
        let query = URLComponents(
            url: baseURL.appendingPathComponent("/api/key/history"),
            resolvingAgainstBaseURL: false
        )
        query?.queryItems = [
            URLQueryItem(name: "deviceId", value: deviceId),
            URLQueryItem(name: "limit", value: String(limit)),
        ]
        guard let url = query?.url else { throw ZumeTransportError.invalidURL }
        let response = try await transport.request(method: "GET", path: url.absoluteString)
        let json = try Self.object(from: response)
        let history = json["history"] as? [[String: AnyHashable]] ?? []
        return history.map { raw in
            KeyHistoryEntry(
                id: raw["id"] as? String ?? "",
                keyId: raw["key_id"] as? String,
                event: raw["event"] as? String ?? "",
                success: raw["success"] as? Bool ?? true,
                createdAt: raw["created_at"] as? String,
                metadata: Self.stringMetadata(raw["metadata"])
            )
        }
    }

    public func resetDevice(deviceId: String) async throws -> RegistrationResult {
        let response = try await transport.request(
            method: "POST",
            path: "/api/device/reset",
            body: ["deviceId": deviceId]
        )
        let json = try Self.object(from: response)
        guard let token = json["deviceToken"] as? String else {
            throw ZumeError(statusCode: 500, code: "MISSING_TOKEN", message: "Reset did not return a device token.")
        }
        tokenStore.write(token)
        return RegistrationResult(
            deviceId: json["deviceId"] as? String ?? deviceId,
            deviceToken: token,
            platform: platform.rawValue,
            appId: appId,
            registeredAt: nil
        )
    }

    public func logout() { tokenStore.clear() }

    // MARK: - Helpers

    private static func object(from response: ZumeHTTPResponse) throws -> [String: AnyHashable] {
        guard response.statusCode >= 200 && response.statusCode < 300 else {
            let parsed = (try? JSONSerialization.jsonObject(with: response.body, options: [.fragmentsAllowed])) as? [String: AnyHashable] ?? [:]
            let error = parsed["error"] as? [String: AnyHashable] ?? [:]
            throw ZumeError(
                statusCode: response.statusCode,
                code: error["code"] as? String ?? "HTTP_\(response.statusCode)",
                message: error["message"] as? String ?? "ZUME request failed.",
                details: Self.stringMetadata(error["details"])
            )
        }
        guard let parsed = (try? JSONSerialization.jsonObject(with: response.body, options: [.fragmentsAllowed])) as? [String: AnyHashable] else {
            throw ZumeError(statusCode: response.statusCode, code: "INVALID_JSON", message: "The server returned an invalid JSON object.")
        }
        return parsed
    }

    private static func stringMetadata(_ value: Any?) -> [String: String] {
        guard let raw = value as? [String: AnyHashable] else { return [:] }
        var result: [String: String] = [:]
        for (key, entry) in raw {
            if let string = entry as? String { result[key] = string }
            else if let number = entry as? NSNumber { result[key] = number.stringValue }
            else if let bool = entry as? Bool { result[key] = bool ? "true" : "false" }
        }
        return result
    }
}
