import Foundation

/// Persistence hook for device tokens. The SDK does not write tokens to disk by
/// default; production apps should back this with the Keychain.
public protocol TokenStoring: AnyObject {
    func read() -> String?
    func write(_ token: String?)
    func clear()
}

/// In-memory token store. Suitable for demos and short-lived sessions.
public final class InMemoryTokenStore: TokenStoring {
    private var token: String?

    public init() {}

    public func read() -> String? { token }
    public func write(_ value: String?) { token = value }
    public func clear() { token = nil }
}
