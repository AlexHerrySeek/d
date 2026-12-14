import XCTest
@testable import KeySystemCrypto

final class KeyCodecTests: XCTestCase {

    private let format = KeyCodec.KeyFormat(groups: 4, charsPerGroup: 4)

    func testGenerateProducesFormattedKeys() {
        for _ in 0..<50 {
            let key = KeyCodec.generate(format: format)
            XCTAssertEqual(key.count, 19)
            XCTAssertEqual(key, key.uppercased())
            XCTAssertFalse(key.contains(where: { "ILOU".contains($0) }))
            XCTAssertEqual(try KeyCodec.normalize(key, format: format), key.replacingOccurrences(of: "-", with: ""))
        }
    }

    func testNormalizeAcceptsSeparatorsAndRejectsAmbiguousCharacters() {
        XCTAssertEqual(try KeyCodec.normalize("abcd-efgh-jkmn-pqrs", format: format), "ABCDEFGHJKMNPQRS")
        XCTAssertEqual(try KeyCodec.normalize("AB CD EF GH JK MN PQ RS", format: format), "ABCDEFGHJKMNPQRS")
        XCTAssertThrowsError(try KeyCodec.normalize("abcd-efgh-ijkl-mnop", format: format))
        XCTAssertThrowsError(try KeyCodec.normalize("ABC", format: format))
        XCTAssertThrowsError(try KeyCodec.normalize("ABCDEFGHJKMNPQRA", format: format))
    }

    func testKeyHashIsStableAndPepperBound() {
        let pepper = Data(repeating: 7, count: 32)
        let first = KeyCodec.keyHash("ABCDEFGHJKMNPQRS", pepper: pepper)
        XCTAssertEqual(first, KeyCodec.keyHash("ABCDEFGHJKMNPQRS", pepper: pepper))
        XCTAssertNotEqual(first, KeyCodec.keyHash("ABCDEFGHJKMNPQRS", pepper: Data(repeating: 8, count: 32)))
        XCTAssertEqual(first.count, 64)
        XCTAssertTrue(first.allSatisfy { $0.isHexDigit })
    }

    func testSha256HexMatchesKnownVector() {
        XCTAssertEqual(
            KeyCodec.sha256Hex(Data("abc".utf8)),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        )
    }

    func testKeyPrefixIsDisplayOnly() {
        XCTAssertEqual(KeyCodec.keyPrefix("ABCDEFGHJKMNPQRS", format: format), "ABCD")
    }
}
