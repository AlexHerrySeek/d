#!/usr/bin/env bash
# Builds a distributable XCFramework from the KeySystem sources.
#
# Usage: ./scripts/build-xcframework.sh [output-dir]
#
# Requires Xcode and (optionally) XcodeGen:
#   brew install xcodegen
#   xcodegen generate --spec ios/project.yml
#
# Swift Package Manager consumers do not need this step: Package.swift is the
# primary distribution path. The XCFramework exists for teams that prefer to
# drag a single binary framework into their Xcode project.
set -euo pipefail

OUTPUT_DIR="${1:-build/xcframework}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="$ROOT/KeySystem.xcodeproj"

if [[ ! -d "$PROJECT" ]]; then
  if ! command -v xcodegen >/dev/null 2>&1; then
    echo "KeySystem.xcodeproj not found. Install XcodeGen and run:" >&2
    echo "  xcodegen generate --spec $ROOT/project.yml" >&2
    exit 1
  fi
  (cd "$ROOT" && xcodegen generate --spec project.yml)
fi

mkdir -p "$OUTPUT_DIR"

DEVICE_FRAMEWORK="$(xcodebuild \
  -project "$PROJECT" \
  -target KeySystem \
  -configuration Release \
  -sdk iphoneos \
  -arch arm64 \
  -derivedDataPath "$ROOT/build/device" \
  BUILD_LIBRARY_FOR_DISTRIBUTION=YES \
  SKIP_INSTALL=NO \
  ONLY_ACTIVE_ARCH=NO \
  | awk '/^\/.*KeySystem\.framework$/ { print $NF; exit }')"

SIM_FRAMEWORK="$(xcodebuild \
  -project "$PROJECT" \
  -target KeySystem \
  -configuration Release \
  -sdk iphonesimulator \
  -arch arm64 \
  -derivedDataPath "$ROOT/build/simulator" \
  BUILD_LIBRARY_FOR_DISTRIBUTION=YES \
  SKIP_INSTALL=NO \
  ONLY_ACTIVE_ARCH=NO \
  | awk '/^\/.*KeySystem\.framework$/ { print $NF; exit }')"

if [[ -z "$DEVICE_FRAMEWORK" || ! -d "$DEVICE_FRAMEWORK" || -z "$SIM_FRAMEWORK" || ! -d "$SIM_FRAMEWORK" ]]; then
  echo "Framework build failed; inspect the xcodebuild output above." >&2
  exit 1
fi

xcodebuild -create-xcframework \
  -framework "$DEVICE_FRAMEWORK" \
  -framework "$SIM_FRAMEWORK" \
  -output "$OUTPUT_DIR/KeySystem.xcframework"

echo "Created $OUTPUT_DIR/KeySystem.xcframework"
