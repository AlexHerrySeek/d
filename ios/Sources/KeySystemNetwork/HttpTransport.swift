import Foundation

/// Minimal HTTP result type used by the API client. */
public struct HttpResponse: Sendable {
    public let status: Int
    public let body: String

    public init(status: Int, body: String) {
        self.status = status
        self.body = body
    }
}

/// Transport abstraction so tests can substitute a fake server. */
public protocol HttpTransport {
    func execute(
        method: String,
        url: URL,
        headers: [String: String],
        body: String?
    ) async throws -> HttpResponse
}

/// `URLSession`-backed transport with conservative resource limits. */
public struct URLSessionTransport: HttpTransport {
    private let session: URLSession

    public init(session: URLSession = URLSession.shared) {
        self.session = session
    }

    public func execute(
        method: String,
        url: URL,
        headers: [String: String],
        body: String?
    ) async throws -> HttpResponse {
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (name, value) in headers {
            request.setValue(value, forHTTPHeaderField: name)
        }
        if let body {
            request.httpBody = Data(body.utf8)
        }
        let (data, response) = try await session.data(for: request)
        let http = response as? HTTPURLResponse
        return HttpResponse(status: http?.statusCode ?? 0, body: String(data: data, encoding: .utf8) ?? "")
    }
}
