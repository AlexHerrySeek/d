import Foundation
import KeySystemNetwork

/// Configuration for [KeySystem].
public struct KeySystemConfiguration: Sendable {
    /// HTTPS origin of the API, for example `https://api.example.com`.
    public let baseUrl: URL
    public init(baseUrl: String) throws {
        guard var components = URLComponents(string: baseUrl) else {
            throw KeySystemError(code: "INVALID_CONFIGURATION", message: "baseUrl is not a valid URL")
        }
        guard components.scheme == "https" else {
            throw KeySystemError(code: "INVALID_CONFIGURATION", message: "baseUrl must use HTTPS")
        }
        guard let url = components.url else {
            throw KeySystemError(code: "INVALID_CONFIGURATION", message: "baseUrl is not a valid URL")
        }
        self.baseUrl = url
    }
}
