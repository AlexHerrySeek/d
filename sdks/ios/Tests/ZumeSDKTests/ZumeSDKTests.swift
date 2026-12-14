import XCTest
@testable import ZumeSDK

final class ZumeSDKTests: XCTestCase {
    func testDeviceIdentifiersAreUniqueUUIDs() {
        let first = ZumeDeviceId.new()
        let second = ZumeDeviceId.new()
        XCTAssertNotEqual(first, second)
        XCTAssertTrue(first.lowercased().matches(#"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"#))
    }

    func testHardwareIdentifierIsPrefixed() {
        XCTAssertTrue(ZumeHardwareId.stableHwid().hasPrefix("ios:"))
    }

    func testErrorDescriptionIsTheServerMessage() {
        let error = ZumeError(statusCode: 429, code: "RATE_LIMITED", message: "Too many requests.")
        XCTAssertEqual(error.errorDescription, "Too many requests.")
        XCTAssertEqual(error.code, "RATE_LIMITED")
    }

    func testTokenStoreRoundTrip() {
        let store = InMemoryTokenStore()
        XCTAssertNil(store.read())
        store.write("token")
        XCTAssertEqual(store.read(), "token")
        store.clear()
        XCTAssertNil(store.read())
    }
}
