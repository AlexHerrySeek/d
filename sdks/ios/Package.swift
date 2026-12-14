// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ZumeSDK",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [
        .library(name: "ZumeSDK", targets: ["ZumeSDK"]),
    ],
    targets: [
        .target(name: "ZumeSDK"),
        .testTarget(name: "ZumeSDKTests", dependencies: ["ZumeSDK"]),
    ]
)
