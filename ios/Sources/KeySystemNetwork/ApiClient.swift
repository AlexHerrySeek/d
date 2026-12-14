import Foundation
import KeySystemCrypto
import KeySystemStorage

/// Request payloads. The canonical request hash covers the exact serialized
/// bytes, so these encoders must not be reordered by the caller.
struct GenerateKeyRequest: Encodable {
    let activate: Bool
    let ttlHours: Int?
    let replace: Bool
}

struct ActivateKeyRequest: Encodable {
    let key: String
    let ttlHours: Int?
}

struct VerifyKeyRequest: Encodable {
    let key: String
}

struct RefreshKeyRequest: Encodable {
    let keyId: String?
    let key: String?
    let mode: RefreshMode
    let ttlHours: Int?
}

struct RevokeKeyRequest: Encodable {
    let keyId: String?
    let key: String?
    let reason: String?
}

/// Fully signed HTTP client for the reference API.
///
/// The first authenticated call obtains a challenge, signs it with the Keychain
/// key, and exchanges it for a short-lived bearer token. Tokens are held in
/// memory only; a cold start simply repeats the challenge.
public final class ApiClient {

    private let baseUrl: URL
    private let transport: any HttpTransport
    private let keychain: KeychainStore
    private let hardwareId: () throws -> String
    private let lock = NSLock()

    private var token: String?
    private var tokenExpiresAt: Date?

    /// Current bearer token, or `nil` before the first authenticated call. */
    public var sessionToken: String? {
        lock.lock(); defer { lock.unlock() }
        return token
    }

    public init(baseUrl: URL, transport: any HttpTransport, keychain: KeychainStore, hardwareId: @escaping () throws -> String) {
        precondition(baseUrl.scheme == "https", "KeySystem requires an HTTPS API endpoint")
        self.baseUrl = baseUrl
        self.transport = transport
        self.keychain = keychain
        self.hardwareId = hardwareId
    }

    // MARK: - Key lifecycle

    public func generateKey(
        activate: Bool = true,
        ttlHours: Int? = nil,
        replace: Bool = true
    ) async throws -> GeneratedKey {
        let payload = GenerateKeyRequest(activate: activate, ttlHours: ttlHours, replace: replace)
        let data = try await send("POST", "/api/key/generate", body: payload)
        return try decode(data, as: GeneratedKey.self)
    }

    public func activateKey(key: String, ttlHours: Int? = nil) async throws -> KeyStatus {
        let payload = ActivateKeyRequest(key: key, ttlHours: ttlHours)
        let data = try await send("POST", "/api/key/activate", body: payload)
        return try decode(data, as: KeyStatus.self)
    }

    public func verifyKey(_ key: String) async throws -> VerificationResult {
        let payload = VerifyKeyRequest(key: key)
        let data = try await send("POST", "/api/key/verify", body: payload)
        return try decode(data, as: VerificationResult.self)
    }

    public func isKeyValid(_ key: String) async throws -> Bool {
        try await verifyKey(key).valid
    }

    public func status(keyId: String? = nil) async throws -> KeyStatus {
        let query = keyId.map { "key_id=\($0)" } ?? ""
        let data = try await send("GET", "/api/key/status", query: query)
        return try decode(data, as: KeyStatus.self)
    }

    public func refreshKey(
        keyId: String? = nil,
        key: String? = nil,
        mode: RefreshMode = .extend,
        ttlHours: Int? = nil
    ) async throws -> RefreshResult {
        guard keyId != nil || key != nil else { throw KeySystemError(code: "INVALID_REQUEST", message: "keyId or key is required") }
        guard !(keyId != nil && key != nil) else { throw KeySystemError(code: "INVALID_REQUEST", message: "provide either keyId or key, not both") }
        let payload = RefreshKeyRequest(keyId: keyId, key: key, mode: mode, ttlHours: ttlHours)
        let data = try await send("POST", "/api/key/refresh", body: payload)
        return try decode(data, as: RefreshResult.self)
    }

    public func revokeKey(keyId: String? = nil, key: String? = nil, reason: String? = nil) async throws {
        guard keyId != nil || key != nil else { throw KeySystemError(code: "INVALID_REQUEST", message: "keyId or key is required") }
        let payload = RevokeKeyRequest(keyId: keyId, key: key, reason: reason)
        _ = try await send("POST", "/api/key/revoke", body: payload)
    }

    // MARK: - Internals

    private func send(method: String, _ path: String, query: String = "", body: (any Encodable)? = nil) async throws -> String {
        if needsAuthentication {
            try await authenticate()
        }
        let serialized = body.flatMap { try? JSONEncoder().encode($0) }
        let bodyText = serialized.flatMap { String(data: $0, encoding: .utf8) }
        let url = makeURL(path: path, query: query)
        let nonce = randomNonce()
        let timestampMs = Int64(Date().timeIntervalSince1970 * 1000)
        let canonical = RequestSigner.canonicalRequest(
            method: method,
            path: url.path,
            query: query,
            body: Data(bodyText?.utf8 ?? ""),
            timestampMs: timestampMs,
            nonce: nonce
        )
        let signature = try sign(canonical)
        var headers = [
            "Content-Type": "application/json",
            "X-Key-System-Timestamp": String(timestampMs),
            "X-Key-System-Nonce": nonce,
            "X-Key-System-Signature": base64Url(signature),
        ]
        if let token = currentToken { headers["Authorization"] = "Bearer \(token)" }
        let response = try await transport.execute(method: method, url: url, headers: headers, body: bodyText)
        guard (200..<300).contains(response.status) else {
            let code = errorCode(from: response.body)
            let detail = errorDetail(from: response.body) ?? "Request failed with HTTP \(response.status)"
            throw KeySystemError(code: code, message: detail, httpStatus: response.status)
        }
        return response.body
    }

    private var needsAuthentication: Bool {
        lock.lock(); defer { lock.unlock() }
        guard let token, let expiresAt else { return true }
        return expiresAt.timeIntervalSinceNow < 60
    }

    private var currentToken: String? {
        lock.lock(); defer { lock.unlock() }
        return token
    }

    private func authenticate() async throws {
        let hwid = try hardwareId()
        let challengeRequest = try JSONEncoder().encode(["hwid": hwid])
        let challenge = try await transport.execute(
            method: "POST",
            url: makeURL(path: "/api/device/challenge"),
            headers: ["Content-Type": "application/json"],
            body: String(data: challengeRequest, encoding: .utf8)
        )
        guard challenge.status == 201 || challenge.status == 200 else {
            throw KeySystemError(code: errorCode(from: challenge.body), message: errorDetail(from: challenge.body) ?? "Challenge failed", httpStatus: challenge.status)
        }
        guard let json = try? JSONSerialization.jsonObject(with: Data(challenge.body.utf8)) as? [String: Any],
              let rawChallenge = json["challenge"] as? String,
              let challengeId = json["challenge_id"] as? String else {
            throw KeySystemError(code: "INVALID_RESPONSE", message: "Malformed challenge response")
        }
        let privateKey = try loadOrCreateSigningKey()
        let signature = try RequestSigner.sign(canonical: RequestSigner.canonicalChallenge(rawChallenge), privateKey: privateKey)
        let verifyPayload = try JSONSerialization.data(withJSONObject: [
            "hwid": hwid,
            "challenge_id": challengeId,
            "challenge": rawChallenge,
            "signature": base64Url(signature),
        ])
        let verified = try await transport.execute(
            method: "POST",
            url: makeURL(path: "/api/device/verify"),
            headers: ["Content-Type": "application/json"],
            body: String(data: verifyPayload, encoding: .utf8)
        )
        guard verified.status == 200, let json = try? JSONSerialization.jsonObject(with: Data(verified.body.utf8)) as? [String: Any],
              let issuedToken = json["token"] as? String else {
            throw KeySystemError(code: errorCode(from: verified.body), message: errorDetail(from: verified.body) ?? "Token exchange failed", httpStatus: verified.status)
        }
        let expiresAt = (json["expires_at"] as? String).flatMap(parseISO8601) ?? Date().addingTimeInterval(3600)
        lock.lock(); token = issuedToken; tokenExpiresAt = expiresAt; lock.unlock()
    }

    private func loadOrCreateSigningKey() throws -> P256.Signing.PrivateKey {
        if let raw = try KeychainStore.loadData(account: "signing-key"), raw.count == 32 {
            return try P256.Signing.PrivateKey(rawRepresentation: raw)
        }
        let key = P256.Signing.PrivateKey()
        try KeychainStore.saveData(key.rawRepresentation, account: "signing-key")
        return key
    }

    private func sign(_ canonical: String) throws -> Data {
        let key = try loadOrCreateSigningKey()
        return try RequestSigner.sign(canonical: canonical, privateKey: key)
    }

    private func decode<T: Decodable>(_ body: String, as type: T.Type) throws -> T {
        let data = Data(body.utf8)
        guard !data.isEmpty else { throw KeySystemError(code: "INVALID_RESPONSE", message: "Empty response body") }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let value = try container.decode(String.self)
            guard let date = parseISO8601(value) else {
                throw DecodingError.dataCorruptedError(
                    in: container,
                    debugDescription: "Unrecognized ISO-8601 date: \(value)"
                )
            }
            return date
        }
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw KeySystemError(code: "INVALID_RESPONSE", message: "Malformed response: \(error.localizedDescription)")
        }
    }

    private func errorCode(from body: String) -> String {
        guard let data = body.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let code = json["code"] as? String else { return "HTTP_ERROR" }
        return code
    }

    private func errorDetail(from body: String) -> String? {
        guard let data = body.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let detail = json["detail"] as? String else { return nil }
        return detail
    }

    private func makeURL(path: String, query: String = "") -> URL {
        let trimmed = baseUrl.absoluteString.hasSuffix("/") ? String(baseUrl.absoluteString.dropLast()) : baseUrl.absoluteString
        let normalizedPath = path.hasPrefix("/") ? path : "/\(path)"
        var urlString = trimmed + normalizedPath
        if !query.isEmpty { urlString += "?\(query)" }
        return URL(string: urlString) ?? baseUrl
    }

    private func parseISO8601(_ value: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }

    private func randomNonce() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        precondition(SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess)
        return base64Url(Data(bytes))
    }

    private func base64Url(_ data: Data) -> String {
        data.base64EncodedString(options: [.base64URLEncoded, .withoutPadding])
    }
}
