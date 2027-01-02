#!/usr/bin/env bash
set -euo pipefail
target=${1:-chromium}
scratch=$(mktemp -d)
export PROFILE_RUN="${scratch##*/}"
trap 'rm -rf "$scratch"' EXIT
mkdir -p coverage/profile
CAP_BUILD=1 node_modules/.bin/vite build --outDir "$scratch/dist"
node --experimental-strip-types scripts/prepareProfile.ts "$scratch/dist"
case "$target" in
  chromium|chromium-slow|webkit)
    node --experimental-strip-types scripts/profileBrowser.ts "$scratch/dist" "$target" ;;
  android|ios)
    if [[ $target == android ]]; then
      : "${ANDROID_SERIAL:?Select one test device explicitly with ANDROID_SERIAL}"
    fi
    git archive HEAD "$target" | tar -x -C "$scratch"
    cp package.json capacitor.config.ts "$scratch/"
    ln -s "$PWD/node_modules" "$scratch/node_modules"
    (
      cd "$scratch"
      node_modules/.bin/cap sync "$target"
      if [[ $target == ios ]]; then
        bash "$OLDPWD/scripts/profile-ios.sh" "$OLDPWD"
        exit 0
      fi
      cd android
      # Give the synthetic-input APK a distinct package and no mic permission.
      sed -i.bak 's/applicationId "com.badkirill.anystring"/applicationId "com.badkirill.anystring.profile"/' app/build.gradle
      grep -q 'applicationId "com.badkirill.anystring.profile"' app/build.gradle
      sed -i.bak '/android.permission.RECORD_AUDIO/d' app/src/main/AndroidManifest.xml
      labels=app/src/main/res/values/strings.xml
      sed 's/>Anystring</>Anystring Profile</g' "$labels" > "$scratch/labels.xml"
      mv "$scratch/labels.xml" "$labels"
      export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
      ./gradlew --offline assembleDebug
      adb install -r app/build/outputs/apk/debug/app-debug.apk
    )
    if [[ $target == android ]]; then
      node --experimental-strip-types scripts/profileAndroid.ts
    fi ;;
  *) echo 'Expected chromium, chromium-slow, webkit, ios or android'  >&2; exit 1 ;;
esac
