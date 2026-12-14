import Foundation

/// Generates a client-side device identifier. The identifier is a UUID owned by
/// the application install; it is not derived from hardware.
public enum ZumeDeviceId {
    public static func new() -> String {
        UUID().uuidString.lowercased()
    }
}
