import XCTest
@testable import KeySystemCrypto

final class CanonicalTests: XCTestCase {

    func testCanonicalRequestMatchesServerFormat() {
        let body = Data("{\"key\":\"ABCD\"}".utf8)
        let canonical = RequestSigner.canonicalRequest(
            method: "POST",
            path: "/api/key/verify",
            query: "",
            body: body,
            timestampMs: 1_700_000_000_000,
            nonce: "nonce-value"
        )
        let lines = canonical.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        XCTAssertEqual(lines.count, 7)
        XCTAssertEqual(lines[0], "KEYSYSTEM-REQUEST-V1")
        XCTAssertEqual(lines[1], "POST")
        XCTAssertEqual(lines[2], "/api/key/verify")
        XCTAssertEqual(lines[3], "")
        XCTAssertEqual(lines[4], KeyCodec.sha256Hex(body))
        XCTAssertEqual(lines[5], "1700000000000")
        XCTAssertEqual(lines[6], "nonce-value")
    }

    func testCanonicalChallengeIncludesDomainSeparator() {
        XCTAssertEqual(RequestSigner.canonicalChallenge("challenge-value"), "KEYSYSTEM-CHALLENGE-V1\nchallenge-value")
    }
}
