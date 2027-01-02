#!/usr/bin/env bash
set -euo pipefail
root=$1
device=$(xcrun simctl create "Anystring audio profile" "${PROFILE_IPHONE:-com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro}" "${PROFILE_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-26-1}")
trap 'xcrun simctl delete "$device"' EXIT
xcrun simctl boot "$device"
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$PWD/build" \
  PRODUCT_BUNDLE_IDENTIFIER=com.badkirill.anystring.profile build
xcrun simctl install "$device" build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch --console-pty "$device" com.badkirill.anystring.profile > profile.log 2> error.log &
node --experimental-strip-types "$root/scripts/profileSimulator.ts" "$root"
