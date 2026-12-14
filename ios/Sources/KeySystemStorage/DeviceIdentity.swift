import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// Stable, non-restricted device identifier.
///
/// iOS exposes `identifierForVendor`, which is scoped to the app's vendor and
/// is not one of the identifiers Apple restricts (serial number, IMEI, MAC
/// address, and other hardware identifiers are unavailable to apps). The value
/// is persisted in the Keychain so that a process restart does not change the
/// identity.
///
/// Reinstall handling: `identifierForVendor` changes when the app is uninstalled
/// and reinstalled, so a reinstalled app legitimately registers as a new device.
/// This is the safe default: silently reusing an identifier after uninstall
/// would let a device claim another installation's key.
public enum DeviceIdentity {

    private static let account = "hwid"

    /// Return the stable HWID for this installation.
    public static func hardwareId() throws -> String {
        if let stored = try KeychainStore.loadString(account: account), !stored.isEmpty {
            return stored
        }
        let vendor = vendorIdentifier()
        let derived = if let vendor {
            "ios-\(vendor.lowercased())"
        } else {
            "device-\(UUID().uuidString.lowercased())"
        }
        try KeychainStore.saveString(derived, account: account)
        return derived
    }

    /// `identifierForVendor` is iOS-only; the test suite also builds on macOS,
    /// where an ephemeral value keeps the identity stable for the process.
    private static func vendorIdentifier() -> String? {
        #if canImport(UIKit)
        return UIDevice.current.identifierForVendor?.uuidString
        #else
        return nil
        #endif
    }
}
