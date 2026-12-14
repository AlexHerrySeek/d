import Foundation

/// Typed failure raised by the SDK.
public struct KeySystemError: Error, CustomStringConvertible, Sendable {
    /// Stable machine-readable code (for example `INVALID_KEY` or `HTTP_ERROR`). */
    public let code: String
    /// Human-readable description safe to show in diagnostics. */
    public let message: String
    /// HTTP status when the failure originated from a response. */
    public let httpStatus: Int?

    public init(code: String, message: String, httpStatus: Int? = nil) {
        self.code = code
        self.message = message
        self.httpStatus = httpStatus
    }

    public static func malformedKey(_ detail: String) -> KeySystemError {
        KeySystemError(code: "INVALID_KEY", message: detail)
    }

    public var description: String { "\(code): \(message)" }
}
