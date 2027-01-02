# Testing

Tags: `test`, `vitest`, `playwright`, `e2e`, `maestro`

## Unit (Vitest)

TDD is mandatory for code changes ([sdd-tdd.md](sdd-tdd.md)): failing test first,
then the smallest implementation. Do not write production code and match tests after.

- Command: `npm run test` (included in `npm run check` and CI) — Vitest + v8
  coverage. Watch without the gate: `npm run test:watch`.
- Gate: **95%** lines, statements, functions, and branches on `src/**/*.{ts,tsx}`
  excluding `src/main.tsx`, `*.d.ts`, tests, and `src/test/**`.
- **Edge-case coverage ≥ 80%** (`MIN_EDGE_CASE_COVERAGE` in
  `src/quality/edgeCaseCoverage.ts`). The catalog is `src/quality/edgeCases.ts`.
  Each covered entry names a test file that contains its id (`EC-…`). Hardware
  cases may stay `testFile: null` with a reason, and they still count in the
  denominator. Every new feature adds its boundaries to the catalog in the same
  change so the ratio does not fall.
- Environment: **jsdom**. React/hooks tests use Testing Library
  (`@testing-library/react`, `user-event`).
- Config: `vite.config.ts` excludes `e2e/**` from Vitest; setup is
  `src/test/vitest.setup.ts`.
- Rule: every `src/core/` module has colocated `*.test.ts` / `*.test.tsx`.
- Also: `scripts/appReleaseVersion.test.ts`, `src/platform/appVersion.test.ts`,
  `src/quality/edgeCases.test.ts` (the 80% catalog gate).
- Prefer behavior tests (F1 detection, analyzer nearest string, storage migrate,
  UI copy, start/stop). Do not assert tautologies (`typeof fn === 'function'`)
  or early-return after `toBeDefined()` so a missing value would still pass.
- Seed `Math.random` in audio/synth tests. Use fake timers instead of wall-clock
  waits. `src/main.tsx` is bootstrap-only (Playwright covers load).

Run `npm run test:audio-quality -- origin/master` for the per-instrument
comparison. Both revisions use the same cases from `src/test/recordingCorpus.ts`.
The reports contain offline fixtures only.

The [recorded-string tests](audio.md#recorded-guitar-and-bass) share
`src/test/recording.ts` for WAV decoding, window delivery and target scoring.
Use `npm run test:recordings` for the detailed logs across all seven instruments,
including [bowed strings and ukulele](audio.md#recorded-ukulele-and-bowed-strings)
and [adaptive sensitivity](audio.md#adaptive-sensitivity).

## E2E (Playwright — web / deterministic audio)

| File                            | Focus                                                                   |
| ------------------------------- | ----------------------------------------------------------------------- |
| `e2e/helpers.ts`                | Mic stub/deny/missing/unavailable, `spyReferenceTone`, storage helpers  |
| `e2e/adaptive.spec.ts`          | Faint A2 after a quiet lead-in through a Web Audio microphone stub      |
| `e2e/concert-pitch.spec.ts`     | 108 Hz A2 in both modes, reload, return to 440 Hz                       |
| `e2e/about.spec.ts`             | Settings sheet shows `package.json` version and build number            |
| `e2e/about-analytics.spec.ts`   | Settings toggle turns anonymous statistics off                          |
| `e2e/telemetry.spec.ts`         | Intercepted v2 ingest, consent, rebuild, guitar → bass and denial       |
| `e2e/review-prompt.spec.ts`     | Web rating banner after the third in-tune session                       |
| `e2e/privacy-notice.spec.ts`    | Policy banner, link, and acceptance across reload                       |
| `e2e/landing.spec.ts`           | Marketing landing names bowed strings and opens `/app/`                 |
| `e2e/smoke.spec.ts`             | Deployed/live smoke                                                     |
| `e2e/guided.spec.ts`            | Two guitar passes on a 320 px viewport, correction and return to Auto   |
| `e2e/tuner.spec.ts`             | Strings + chromatic, needle motion, quiet E2 through B8 with a stub mic |
| `e2e/mic-permissions.spec.ts`   | Denied / missing / busy / unavailable, lost worklet messages and retry  |
| `e2e/reference-tone.spec.ts`    | Preview taps, listening and output after a frozen clock                 |
| `e2e/background-resume.spec.ts` | Tone + mic recovery after a 10-minute background (`stubLongBackground`) |
| `e2e/capture-lifetime.spec.ts`  | Cancel a worklet load, verify release and wake after silent heartbeats  |
| `e2e/custom-tuning.spec.ts`     | Edit/save custom                                                        |
| `e2e/ukulele.spec.ts`           | Instrument cards + nested presets + Low G + empty My tunings copy       |
| `e2e/bowed.spec.ts`             | Violin, viola, cello, and double bass cards; violin GDAE strings        |
| `e2e/string-list.spec.ts`       | String rail, tab return, swipe and overflow recovery on resume          |
| `e2e/stop-tuning.spec.ts`       | Stop listening                                                          |
| `e2e/store/screenshots.spec.ts` | Store listing PNGs with marketing frames (not in default `test:e2e`)    |
| `e2e/store/marketingFrame.ts`   | Headline + phone-frame compositor for store PNGs                        |

Commands:

- Local full: `npm run test:e2e` (`testIgnore: **/store/**`)
- Live smoke: `npm run test:e2e:live` (or `PLAYWRIGHT_BASE_URL=...`)
- Store screenshots: `npm run screenshots:store` → `store/screenshots/{ios,android}/`
  (`playwright.store.config.ts`: iPhone 6.7" 430×932@3x, Android 432×768@2.5 → 1080×1920).
  Each shot is a framed marketing PNG (eyebrow + headline + phone) covering auto
  detect, cents, presets, note picker, My tunings, tighten/loosen, and Drop D.

## Device profiling

`npm run test:performance -- origin/master` replays the same probe in
Chromium on two app revisions in opposite orders. See the
[CI limits](../../CI.md#chromium-playback-performance-pull-requests)
for latency, missed plucks, frame spacing and renderer CPU.

`PROFILE_ROUNDS=20 npm run profile:device -- chromium` builds a temporary
native-target web bundle, adds an offline input probe and writes results
to `coverage/profile/`. Archive the JSON before the next coverage run.
Only that temporary copy includes the probe and two WAVs. Telemetry and
haptic pulses are disabled. No device microphone or speaker is required.
Each round plays a real E2 or A2 for 1.5 seconds with 100 ms between starts
and the preceding end. The default is 10 rounds. Set 1–1800 for longer tests.

- `chromium` and `webkit` run mobile Playwright presets on loopback.
  `chromium-slow` applies fourfold CPU throttling to the page.
- `ios` builds a Debug app on a temporary iPhone simulator. Set
  `PROFILE_IPHONE` and `PROFILE_RUNTIME` for different installed simulator
  identifiers. Defaults are iPhone 17 Pro and iOS 26.1.
- `android` needs the SDK, JDK 21 and Gradle dependencies cached locally.
  Set `ANDROID_SERIAL` to one test phone or AVD. This installs or replaces
  `com.badkirill.anystring.profile`, a separate Debug app with no microphone
  permission, and stops it after the run. The APK stays installed. A sampled
  focus loss fails the run. An unavailable focus reading is recorded as null.
  The report records the active WebView package and version at both ends.
  A detected update fails the run. Missing provider information stays null.
  Compare only runs with the same verified provider and version across builds.
  Native projects come from HEAD. Web code comes from the working tree.

DOM time runs from scheduling each decoded pluck to the first matching
string hint. Two animation frames approximate a paint. Count misses and
frame intervals above 50 ms. Times include buffering and React scheduling.

`over50ms` counts wall time gaps between animation callbacks, starting at
probe setup. `gapTiming.lateTimestamps` counts those gaps where the browser's
frame timestamps also advanced by more than 50 ms. The first interval has
no previous timestamp and contributes to `unknownTimestamps` if slow.
`withLongTask` counts gaps intersecting one or more browser long tasks.
`withBoth` counts the intersection with late timestamps. Both task counts
are null when the browser lacks Long Tasks support. Overlap alone cannot
establish the cause of a delay. These counters describe the web renderer.
For physical Android checks, capture Perfetto FrameTimeline plus the
`gfx`, `view` and `webview` categories. Limit the analysis to the profile
app's MainActivity surface during playback. Separate app deadline misses
from late presentation by SurfaceFlinger. Compare the RenderThread
`WebViewFunctor::drawVk` slices across the same workload. These are wall
times inside the draw call and can include waits. A held in-tune note
leaves the needle centered, so also exercise smooth pitch changes.

For emulators, inspect `WebViewFunctor::drawGl` when using OpenGL. Alternate
builds, vary the start time between pairs and keep all frames, including
the first one after silence. Report the pooled P99, sample size, count over
50 ms and per-run spread. Compare frame starts on the guest clock across
runs. Periodic stalls can align with the same pluck across multiple launches.
Check a native animation without WebView or audio on the same AVD. Gaps
across all virtual CPUs can affect unrelated views. A guest trace alone
cannot identify the host process responsible.

The callback metric measures synchronous worklet message handling on
the main thread. With a worker this is dispatch time. Use `workerRoundTripMs`
for queue, computation and return time. A zero count indicates no measured
worker responses. Always check delivery, misses and hint timing too. Busy wall time includes scheduling delays. Android process
CPU uses the change in user and system ticks per elapsed second as a share
of one logical core. It includes startup after launch and excludes the
separate WebView renderer. Use a foreground screen with fixed brightness.

For an unplugged Android phone, pair long runs with matching idle controls.
Record OS thermal status, battery temperature and charge before and after.
[Android health fields](https://android.googlesource.com/platform/hardware/interfaces/+/refs/heads/main/health/aidl/android/hardware/health/HealthInfo.aidl)
give tenths of °C, µAh and mV. Whole-device mWh approximates a positive
charge drop times mean endpoint voltage divided by 1,000,000. A charging,
unsupported or unchanged counter gives no estimate. AVD battery and
thermal fields stay null. Use Instruments for physical iPhone profiling.
Repeat physical tests with real microphones to measure actual input delay.

## Lifetime comparison

`scripts/lifetime.sh` prepares two bundles and compares identical bass takes.
`scripts/compareLifetime.ts` drives 100 Chromium cycles per bundle.
`scripts/lifetimeProbe.ts` measures active and retained resources with CDP. It also records the current cycle and scripted action when the frame timestamp or callback gap exceeds 50 ms.
`scripts/lifetimeMetrics.ts` applies [comparison budgets](../../CI.md#tuner-lifetime).
The four recorded bass reports include timing and note errors.

## Native E2E (Maestro)

Chosen stack addition (see `docs/DEVELOPMENT_PLAN.md`): **Maestro** YAML against
Capacitor shells. Covers OS mic permission UX and UI smoke — not deterministic
pitch (simulators lack a reliable instrument path).

| Path                              | Focus                                 |
| --------------------------------- | ------------------------------------- |
| `.maestro/permissions-allow.yaml` | Grant mic → `Stop` visible            |
| `.maestro/permissions-deny.yaml`  | Deny mic → denied error copy          |
| `.maestro/reference-tap.yaml`     | String tap, tabs, all six, start/stop |
| `.maestro/android-modes.yaml`     | Tab cycles, Stop, bass and resume     |
| `scripts/maestro-android.sh`      | Device, WebView and failure artifacts |
| `.maestro/screenshots.yaml`       | Optional native backup shots          |
| `scripts/native-e2e.sh`           | Sync, build, install, run Maestro     |

Commands: `npm run test:e2e:native` (`ios` \| `android` \| `all`),
`npm run cap:build:ios-sim`, `npm run cap:build:android-debug`.

Requires Maestro CLI, a booted iOS Simulator and/or Android emulator, JDK 21 for
Android. Real WKWebView mic samples on a physical iPhone remain a manual check
([native-shell.md](native-shell.md)).

`permissions-deny.yaml` runs on **Android only** (`test:e2e:native android` /
`all`): taps the system “Don’t allow” control
(`permission_deny_button`) and asserts the app does **not** enter listening.
iOS Simulator still feeds `getUserMedia` when mic is “denied”. Exact denied
copy strings stay Playwright assertions (`e2e/mic-permissions.spec.ts`).

Android runs both tab scenarios in CI. The second checks a repeated round
trip with a manual guitar target, a stopped microphone, a switch to four-string
bass and a Home/resume cycle in Chromatic. [CI diagnostics](../../CI.md#android-maestro)
describes the local runner and artifacts.

## Patterns

- Stub the microphone before `page.goto`. The double-bass E1 case decodes
  a quiet recorded WAV into a MediaStream and checks the chromatic display
  after AudioWorklet capture. Other pitch scenarios use oscillators.
- Reference tones counted via `AudioBufferSourceNode.start` spy (oscillator stubs do not count).
- First mic prompt is the **OS** dialog — no in-app pre-permission screen.
  A granted stub mic is already **Stop** on first paint. Denied, missing, and
  unavailable mics still show Start and the error, once.
- E2E / test files relax max-lines / cognitive complexity in ESLint.
- Unit tests must fail when the behavior is wrong (no vacuous `if (!x) return`
  after `toBeDefined()`, no unseeded `Math.random` in pitch tests).

## Open when

Adding coverage for new flows, flaky UI, changing detection thresholds that
break stubbed frequencies, or native permission/shell regressions.

## See also

- [sdd-tdd.md](sdd-tdd.md) · [audio.md](audio.md) · [native-shell.md](native-shell.md) ·
  [ci-cd.md](ci-cd.md) · [patterns-and-rules.md](patterns-and-rules.md)
