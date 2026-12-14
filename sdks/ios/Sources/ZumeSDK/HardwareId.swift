import Foundation
import UIKit

/// Produces a stable, privacy-preserving HWID for the current installation.
///
/// `identifierForVendor` is scoped to the app's vendor and device and is not a
/// serial number or IMEI. It is stable across reinstalls of the same app from the
/// same vendor and can change after a device restore or vendor change; callers
/// should treat it as a fingerprint, not a hardware root of trust.
public enum ZumeHardwareId {
    /// Returns `ios:<identifierForVendor>` when available.
    public static func stableHwid() -> String {
        guard let identifier = UIDevice.current.identifierForVendor?.uuidString else {
            return "ios:unavailable"
        }
        return "ios:\(identifier.lowercased())"
    }
}
