import Foundation

struct ZumeHTTPResponse {
    let statusCode: Int
    let body: Data
    let headers: [String: String]
}

enum ZumeTransportError: Error, LocalizedError {
    case invalidURL
    case encodingFailed

    var errorDescription: String? {
        switch self {
        case .invalidURL: return "The request URL could not be constructed."
        case .encodingFailed: return "The request body could not be encoded."
        }
    }
}

/// Thin URLSession wrapper. JSON encoding and decoding stay in the client so
/// the transport remains independent of API models.
struct ZumeTransport {
    let baseURL: URL
    var session: URLSession = .shared
    var requestTimeout: TimeInterval = 30

    func request(
        method: String,
        path: String,
        token: String? = nil,
        body: [String: Any]? = nil,
        idempotencyKey: String? = nil
    ) async throws -> ZumeHTTPResponse {
        let url = path.hasPrefix("http") ? URL(string: path) : baseURL.appendingPathComponent(path)
        guard let url else { throw ZumeTransportError.invalidURL }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = requestTimeout
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("zume-sdk-ios/1.0", forHTTPHeaderField: "User-Agent")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let idempotencyKey { request.setValue(idempotencyKey, forHTTPHeaderField: "Idempotency-Key") }
        if let body {
            guard let data = try? JSONSerialization.data(withJSONObject: body, options: [.fragmentsAllowed]) else {
                throw ZumeTransportError.encodingFailed
            }
            request.httpBody = data
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw ZumeTransportError.invalidURL
        }
        var headers: [String: String] = [:]
        for (key, value) in http.allHeaderFields {
            if let name = key as? String, let value = value as? String { headers[name.lowercased()] = value }
        }
        return ZumeHTTPResponse(statusCode: http.statusCode, body: data, headers: headers)
    }
}
