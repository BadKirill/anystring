# Native shell (iOS / Android)

Tags: `capacitor`, `ios`, `android`, `native`, `store`, `permissions`, `privacy`  
Paths: `capacitor.config.ts`, `ios/`, `android/`, `src/platform/`, `public/privacy.html`,
`public/support.html`, `public/CNAME`

## Role

Ship the same Vite tuner bundle to the App Store and Google Play. Capacitor 8 wraps
`dist/` in a native binary; there is no second codebase and no native UI.

## Build pipeline

| Command                | Effect                                                       |
| ---------------------- | ------------------------------------------------------------ |
| `npm run build`        | Web/PWA build: `base: '/'`, landing + `/app`, service worker |
| `npm run build:native` | `CAP_BUILD=1`: Vite `root: app`, `base: './'`, no SW         |
| `npm run cap:sync`     | Native build + `cap sync` into `ios/` and `android/`         |
| `npm run cap:ios`      | Sync, then open Xcode                                        |
| `npm run cap:android`  | Sync, then open Android Studio                               |

`CAP_BUILD` uses `root: app` so the shell emits at `dist/index.html` with
relative asset URLs for `capacitor://localhost`. Marketing pages are web-only.

## Toolchain

- Node **22+** (Capacitor 8 requirement, `engines.node`).
- Xcode 26 supports local Debug and Release builds. The deployment target stays iOS 15.
  After `npm run cap:sync`, run `python3 -B ios/ci/cold_start.py` to build Release
  and check both microphone permission states on a temporary iPhone simulator.
  The TestFlight job runs on the `xcode-27` image and selects `Xcode_27.1.app`.
  It fails if that Xcode is missing, so a store binary is not built with an older SDK.
  iOS project uses Swift Package Manager, no CocoaPods.
- Android CLI builds need **JDK 21**; the system JDK 17 fails with
  `invalid source release: 21`. Use Android Studio's bundled runtime:
  `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew assembleDebug`.

## Platform configuration

| Concern        | iOS                                                                                                                 | Android                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Mic permission | `NSMicrophoneUsageDescription` in `Info.plist`                                                                      | `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS` + `android.hardware.microphone` |
| Orientation    | portrait on compact windows; landscape only when the window is regular-width (Duo inner). No `UIRequiresFullScreen` | `android:screenOrientation="portrait"`                                   |
| Privacy        | `PrivacyInfo.xcprivacy` Product Interaction (analytics, not tracking); UserDefaults CA92.1                          | Data Safety form in Play Console                                         |
| Encryption     | `ITSAppUsesNonExemptEncryption = false`                                                                             | n/a                                                                      |
| SDK target     | deployment target 15.0                                                                                              | `targetSdkVersion 36` (required for new apps from 31 Aug 2026)           |

Android `getUserMedia` needs **both** audio permissions. `BridgeWebChromeClient`
launches `MODIFY_AUDIO_SETTINGS` + `RECORD_AUDIO` on every `onPermissionRequest`
and grants the WebView only if each result is `true`; a permission missing from
the manifest always returns `false`, so the mic stays denied no matter what the
user taps in the system dialog.

Version numbers live in `package.json` as `version` (marketing, e.g. `1.1.0`)
and `buildNumber` (store integer, e.g. `9`). That is the only source of truth.

- Android `build.gradle` reads both fields at compile time.
- `npm run stamp:native-version` writes iOS `MARKETING_VERSION` and
  `CURRENT_PROJECT_VERSION` (also runs at the start of `cap:sync`).
- Vite injects `__APP_VERSION__` / `__APP_BUILD__` for the PWA fallback.
- Settings on a native install reads OS metadata via `@capacitor/app`
  (`App.getInfo()`), so the sheet shows the installed binary, not a
  leftover JS constant. Web/PWA uses the bundled values. Display is
  `Version 1.1.0 (9)`.
- A push to `master` bumps the patch version and `buildNumber` in CI
  (`.github/workflows/version-bump.yml`) and pushes that commit. `minor`,
  `major`, and `build` stay manual (`npm run version:minor|major|build`).
  Vitest fails if iOS or Android drift from `package.json`.
  Do not edit versions in Xcode or Android Studio. Build store binaries from
  `master` after the bump commit so Settings matches the binary.
- iOS builds are iPhone only: `TARGETED_DEVICE_FAMILY = 1` in both Debug and
  Release, and `Info.plist` has no `UISupportedInterfaceOrientations~ipad`.
  iPhone Duo is still that family. `UIRequiresFullScreen` is absent so the
  window can resize when the device folds. `TunerBridgeViewController` allows
  landscape only while `horizontalSizeClass == .regular`, so a normal iPhone
  stays portrait. The web view is the controller's root view and tracks the
  scene bounds. The bridge registers `FoldPlugin`, which reads active division
  frames on the main thread using `UIView.reservedRegions(kind:options:)`
  with SDK 27.1+ on iOS 27.1 and later. SDKs 26.x and 27.0 define
  `ANYSTRING_NO_DIVISION_REGIONS` for both device and simulator builds so
  Swift skips the unavailable UIKit call. These builds and earlier iOS
  versions report no crease. Verify that
  `Capacitor.isPluginAvailable('Fold')` is true before testing the empty
  result on an ordinary iPhone, then fold/unfold and rotate on Duo and
  check that the layout follows the active division without repeated events.
  The TestFlight archive passes the same setting
  (`TARGETED_DEVICE_FAMILY=1`). A universal (`"1,2"`) binary makes App Store
  Connect require a 13-inch iPad screenshot. Do not add iPad. Vitest fails if
  the project drifts.

Store release checks an iOS 27 Release cold start before signing for TestFlight.
A green CI run on `master` triggers release of the next version-bump commit
(`.github/workflows/store-release.yml`): TestFlight via `xcodebuild
-exportArchive` (`destination: upload`) and Google Play internal via
`gradlew bundleRelease`. Secrets and the manual re-upload live in
[ci-cd.md](ci-cd.md). Do not commit the keystore, `keystore.properties`, or
the App Store Connect key.

## Icons and splash

`node scripts/generate-icons.mjs` renders everything from `public/icon.svg`:
PWA icons, the iOS asset catalog (1024 icon, 2732 splash), and the Android
launcher/round/adaptive-foreground mipmaps plus splash densities. It reuses the
sizes already present, so run it after `cap add` overwrites placeholders. The
store icon drops the SVG corner radius because both platforms mask their own.

## Runtime seam

`src/platform/runtime.ts` exposes `isNativePlatform()`; `src/platform/appVersion.ts`
reads installed native version via `@capacitor/app`. `src/platform/hapticPulse.ts`
fires one light `Haptics.impact` on iOS and Android, or `navigator.vibrate(20)`
on the web, and returns without throwing when the API is missing. Only
`src/platform/` imports Capacitor. The PWA install hint is hidden when
`isNativePlatform()` is true.

`AudioSession` (`ios/App/App/AudioSession.swift`,
`android/app/src/main/java/com/badkirill/anystring/AudioSessionPlugin.java`) is registered from
`TunerBridgeViewController.capacitorDidLoad` and `MainActivity.onCreate`. While
the mic is open it moves reference tones off the earpiece onto the loudspeaker
without calling `setCategory`. Both platforms expose `preferLoudspeaker` and
`releaseLoudspeaker`. A route reset during startup gets a bounded recheck.
The iOS bridge also exposes `setCaptureSuspended` for the visibility changes
of a connected capture. It calls `setAllMediaPlaybackSuspended` on the tuner
web view. Release it on return and on Stop, including a stop while hidden.
A missing method in an older shell leaves normal recovery available.
Android runs device queries and callbacks on the Capacitor plugin looper.
iOS owns route observers only during capture. Verify recovery after a quick
Stop/Start, a background return, and a headset disconnect on physical phones.
See [audio.md](audio.md).

## iOS microphone risk (open)

WebKit bug 230902: a `getUserMedia` stream inside `WKWebView` can deliver silent
samples to the Web Audio graph while iOS is capturing. Safari is unaffected, so
the PWA works and only the shell is unknown. This must be checked on a real
iPhone — the simulator does not reproduce the bug either way.

1. `npm run cap:ios`, set a signing team, run on a connected iPhone.
2. Start tuning in the app, then attach Safari on the Mac:
   Develop → iPhone → App, and run in the console:

```js
const stream = await navigator.mediaDevices.getUserMedia({
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
})
const ctx = new AudioContext()
const analyser = ctx.createAnalyser()
ctx.createMediaStreamSource(stream).connect(analyser)
const buf = new Float32Array(analyser.fftSize)
setInterval(() => {
  analyser.getFloatTimeDomainData(buf)
  console.log(Math.max(...Array.from(buf, Math.abs)))
}, 500)
```

Non-zero peaks while playing a string mean the web mic path is fine and nothing
else is needed. All zeros mean the bug is present: add `src/audio/micSource.ts`
selecting an `AVAudioEngine` plugin that posts 8192-sample Float32 windows.
`detectPitch` and everything above it stay unchanged either way.

## Store submission notes

- Microphone samples stay on the device and are discarded after analysis.
  When configured, TelemetryDeck receives usage events with a hashed installation
  identifier after the user accepts the current policy and leaves statistics on.
  Events exclude audio, measured frequencies and custom tuning names. Review
  both store disclosures against the release configuration and
  [the event list](analytics.md).
- Age rating: no objectionable content, ages 4+ / Everyone.
- Privacy policy URL: `https://anystring.app/privacy.html`
  (source: `public/privacy.html`). Support URL: `https://anystring.app/support.html`.
  Marketing URL: `https://anystring.app/`.
- Guideline 4.2 (minimum functionality): assets are bundled locally, the app runs
  fully offline with native icon and splash, and real-time pitch DSP is the
  substantive feature — say so in the review notes.

## Store screenshots

Listing PNGs live in `store/screenshots/{ios,android}/` (see README there).
Regenerate with `npm run screenshots:store` (Playwright device viewports + stub
mic, then a headline/phone marketing frame). Scenes cover each tuner function:
auto-detect, chromatic cents, presets, note picker, My tunings, direction
hint, Drop D. Optional native pass: Maestro `.maestro/screenshots.yaml` after a
debug install. Play Console copy lives in `store/play-listing/COPY.md`.

## Native UI automation (Maestro)

Maestro is the chosen Capacitor UI automation tool (not Appium/Detox). Flows under
`.maestro/` exercise OS mic allow/deny and shell smoke. Pitch detection stays on
Playwright stubs — see [testing.md](testing.md).

`npm run store:ratings` prints App Store rating counts for the storefronts in
`scripts/storeRatings.ts`. A storefront with one rating shows that star. Several
ratings stay an average, because Apple does not publish the histogram or the
time of a star-only rating. Written reviews include the date, stars, title, and
text. Google Play does not publish this on a public page.

`npm run store:ratings:publish` sends that same snapshot to TelemetryDeck as
`store.ratings`, `store.reviews`, and one `store.country` signal per rated
storefront. The snapshot time is when the report ran. A star-only rating still
has no public timestamp; a written review keeps its own date in the signal
text. The reporter is one stable user, `anystring-store-report`. A daily
Actions run repeats the publish after merge.

| Script                            | Effect                                     |
| --------------------------------- | ------------------------------------------ |
| `npm run cap:build:ios-sim`       | Sync + `xcodebuild` Debug for Simulator    |
| `npm run cap:build:android-debug` | Sync + `gradlew assembleDebug` (JDK 21)    |
| `npm run test:e2e:native`         | `scripts/native-e2e.sh` build/install/test |

First microphone prompt is the **system** dialog when the tuner opens
(autostart calls `getUserMedia`). There is no custom pre-permission UI. If the
system rejects that call, the existing error copy stays with the Start button
and nothing retries until the user taps Start. Denied path shows `UI.micDenied`.

## Open when

Adding a Capacitor plugin, changing permissions or store metadata, bumping SDK
targets or app version, regenerating icons, debugging native-only audio, or
updating Maestro / store screenshot pipelines.

## See also

- [audio.md](audio.md) — the mic path the shell reuses
- [testing.md](testing.md) — Playwright + Maestro + store screenshots
- [tooling.md](tooling.md) — Vite config and npm scripts
- [ci-cd.md](ci-cd.md) — web deploy and TestFlight / Play internal upload
