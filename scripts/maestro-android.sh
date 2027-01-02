#!/usr/bin/env bash
set -euo pipefail

# Use the same device for Maestro, the version check and the failure artifacts.
serial="${ANDROID_SERIAL:-$(adb get-serialno)}"
results="${MAESTRO_RESULTS:-$PWD/test-results/maestro-android}"
mkdir -p "$results"
export MAESTRO_CLI_NO_ANALYTICS=1

diagnose_failure() {
  local status=$?
  if (( status == 0 )); then return; fi
  set +e
  adb -s "$serial" exec-out screencap -p > "$results/screen.png"
  adb -s "$serial" logcat -d -t 1500 -v threadtime > "$results/logcat.txt"
  adb -s "$serial" shell uiautomator dump /sdcard/anystring-failure.xml &&
    adb -s "$serial" exec-out cat /sdcard/anystring-failure.xml > "$results/hierarchy.xml"
  exit "$status"
}
trap diagnose_failure EXIT

check_webview() {
  local version
  adb -s "$serial" shell dumpsys webviewupdate > "$results/webview.txt"
  version=$(sed -n 's/.*Current WebView package (name, version): ([^,]*, \([0-9.]*\)).*/\1/p' "$results/webview.txt")
  echo "Android WebView $version on $serial"
  if [[ -z "$version" || ( -n "${EXPECTED_WEBVIEW_MAJOR:-}" && "${version%%.*}" != "$EXPECTED_WEBVIEW_MAJOR" ) ]]; then
    echo "Expected WebView ${EXPECTED_WEBVIEW_MAJOR:-provider}, got ${version:-unknown}" >&2
    exit 1
  fi
}

check_webview
if (( $# == 0 )); then
  set -- .maestro/permissions-allow.yaml .maestro/permissions-deny.yaml \
    .maestro/reference-tap.yaml .maestro/android-modes.yaml
fi
maestro --device "$serial" test -p android \
  --debug-output "$results/debug" --test-output-dir "$results/flows" \
  --format JUNIT --output "$results/report.xml" "$@"
check_webview
