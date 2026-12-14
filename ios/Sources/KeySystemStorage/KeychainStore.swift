import Foundation
import Security

/// Small Keychain wrapper used for both the non-exportable signing key and the
/// persisted HWID.
///
/// Items use `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`: readable after
/// the first unlock following a reboot, never migrated to another device, and
/// excluded from backups. The private key itself never leaves the Keychain.
public struct KeychainStore {

    public static let service = "com.keysystem.device"

    private static let accessibility = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

    /// Store raw key material (32-byte P-256 scalar) under [account]. */
    public static func saveData(_ data: Data, account: String) throws {
        try delete(account: account)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: data,
            kSecAttrAccessible as String: accessibility,
        ]
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError(operation: "save", status: status)
        }
    }

    /// Return stored data, or `nil` when no item exists. */
    public static func loadData(account: String) throws -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else {
            throw KeychainError(operation: "load", status: status)
        }
        return item as? Data
    }

    public static func saveString(_ value: String, account: String) throws {
        try saveData(Data(value.utf8), account: account)
    }

    public static func loadString(account: String) throws -> String? {
        guard let data = try loadData(account: account) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    public static func delete(account: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainError(operation: "delete", status: status)
        }
    }
}

struct KeychainError: Error, CustomStringConvertible {
    let operation: String
    let status: OSStatus

    var description: String { "Keychain \(operation) failed with OSStatus \(status)" }
}
