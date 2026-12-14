// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "KeySystem",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "KeySystem", targets: ["KeySystem"]),
        .library(name: "KeySystemCrypto", targets: ["KeySystemCrypto"]),
        .library(name: "KeySystemStorage", targets: ["KeySystemStorage"]),
        .library(name: "KeySystemNetwork", targets: ["KeySystemNetwork"]),
    ],
    dependencies: [],
    targets: [
        .target(
            name: "KeySystemCrypto",
            path: "Sources/KeySystemCrypto"
        ),
        .target(
            name: "KeySystemStorage",
            dependencies: ["KeySystemCrypto"],
            path: "Sources/KeySystemStorage"
        ),
        .target(
            name: "KeySystemNetwork",
            dependencies: ["KeySystemCrypto", "KeySystemStorage"],
            path: "Sources/KeySystemNetwork"
        ),
        .target(
            name: "KeySystem",
            dependencies: ["KeySystemNetwork"],
            path: "Sources/KeySystem"
        ),
        .testTarget(
            name: "KeySystemCryptoTests",
            dependencies: ["KeySystemCrypto"],
            path: "Tests/KeySystemCryptoTests"
        ),
    ]
)
