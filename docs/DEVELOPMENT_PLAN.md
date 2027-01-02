# Anystring — mobile tuner for plucked and bowed strings

## Status

Steps 1–8 and 10 are implemented. The app supports guitar, bass, ukulele, violin,
viola, cello and double bass. It includes 36 presets, editable strings from C0
through B8, saved custom tunings, reference tones and a chromatic mode.
Settings offers English and Russian, light and dark themes, vibration, note
preview, concert pitch and usage statistics.

Concert pitch defaults to A4 = 440 Hz. Select 400–480 Hz in 1 Hz steps or
choose 432, 440, 442 or 443 Hz. The same reference applies to strings,
chromatic analysis and preview tones. Tuning names and note data are unchanged.

The PWA runs at `/app/`. Capacitor packages the same tuner for iPhone and
Android. GitHub Actions verifies builds and automates uploads to TestFlight
and Google Play internal testing. See [CI and delivery](CI.md) and the
[native shell guide](knowledge/areas/native-shell.md).

The [device profiler](knowledge/areas/testing.md#device-profiling) replays
two plucks through the worklet and measures hint timing, frame intervals
and handler time. Android can sample process CPU and device battery fields.
Pitch detection and confirmation run in a dedicated Web Worker per microphone
session. Vite bundles the entry for both shells. Synchronous fallback keeps
tuning usable on blocked or failing workers. The device probe reports worker
round trips separately from the callback that dispatches each window.
The main thread transfers each worklet snapshot to the worker and reuses
acknowledged replay storage. Listening updates read preferences from memory
and skip bounds checks for strings that fit on screen. For callback intervals
above 50 ms, compare frame timestamps and overlapping long tasks separately.
The gauge paints the needle last. A centered start skips the compositor
hint until the first deflection. The checkmark appears in the same update
as the reading. On Android, compare Perfetto FrameTimeline and WebView draw
time during both steady and changing notes. Keep the first frames after
silence in tail percentiles and report late presents separately.
The worklet keeps its full ring and checks each hop during sustained silence
but sends fewer copies to the pitch worker. A preview restores normal cadence.
Cold reference tones use recursive partial synthesis with a direct rounding
fallback. Stop unlinks ended tracks and a persistently muted foreground track
uses the existing bounded recovery. The iOS shell pairs WebKit suspension
with release on return to keep the audio clock advancing. Check silence, a new attack, route loss
and return from the background separately from pitch quality.
The tuner reuses worklet storage and per-session centering memory
and skips redundant blank and string-row updates. Compare builds in alternating
order on one WebView, then check recorded windows for changes in pitch and timing.

A separate [lifetime check](CI.md#tuner-lifetime) compares 100 cycles per
revision, retained audio resources, animation frames and recorded bass input.

Step 9 remains a physical device check. Validate microphone input in WKWebView,
test real instruments in quiet and noisy rooms, and check interruptions and
Bluetooth routing. Recordings of all seven instruments cover level, noise and overtone changes.
Tests include bowed attacks, vibrato, pizzicato, a ukulele body tap and a muted strum.
Room tests mix three real backgrounds with a separate nylon guitar source, reflections, ringing strings and attenuation. A motor sideband check and filtered retry cover fan noise and traffic.
Synthetic coverage spans all 108 pitches at 44.1 and 48 kHz, including ±45
cents. C0–B8 keeps complete octaves with at least 2.7 cycles in the 8192-sample
window at C0 and over five samples per cycle at B8. A fainter string can pass
when the periodic evidence is strong. Five rejected windows can lower the
session RMS threshold by up to 12 dB in a quiet room. Newly eligible signals
must show harmonics and avoid mains frequencies and their multiples.
Before calibration, only a previously confirmed periodic note can continue
below the startup floor. A short check for shared partials rejects false
lower notes during string changes. Strong second harmonics get a check at
the full period. Regression tests include immediate decay, rising room noise,
phase offsets and changes between neighbouring notes on each instrument.
Octave selection checks odd partials
and the recent confirmed pitch to handle bowed attacks and decaying plucks.
Two clear, independently periodic windows can confirm a note one hop earlier.
Uncertain notes still need three readings. The ±8 cent target stays unchanged. Three consecutive out-of-band readings release a held green. Fixed tones and shifted recordings exercise the boundary separately.

After six consecutive rejected input windows of one kind, show a local
suggestion to move closer, reduce background noise or play a single string.
A pitch candidate immediately restores normal guidance.

Automatic selection tolerates small midpoint reversals. Brief third and
fourth harmonics require fresh confirmation. A downward pass belongs only
to its original reading, tuning and targeting mode.

Guided tuning is optional while listening in Strings. It follows the displayed
order, then asks for a fresh pass over every string. Each step needs two
consecutive detector readings within ±8 cents. A miss on the final check
keeps the same target until corrected. Progress lasts only for this run.

Each PR compares audio quality against its base with identical fixtures,
paired time to first note and separate noise and false-green controls.
A second [PR check](CI.md#chromium-playback-performance-pull-requests)
compares playback latency, misses, frame intervals and renderer CPU in Chromium.

Start with [the agent protocol](knowledge/AGENT_PROTOCOL.md) and
[local knowledge index](knowledge/INDEX.md). External wiki updates are manual.

**E2E / store assets decision:** Playwright remains the deterministic web e2e
layer (stub mic, permission error copy, reference-tone spy, chromatic/strings).
**Maestro** is the chosen native UI automation for Capacitor iOS/Android
simulators (OS mic allow/deny + shell smoke) — not Appium or Detox. Store phone
screenshots are generated via `npm run screenshots:store` into
`store/screenshots/`. Native pitch-on-simulator is not asserted; real-device mic
verification stays manual.

Android CI runs the permission and mode-switching flows on the same debug
APK across two WebView versions. See [CI diagnostics](CI.md#android-maestro).

## Product and platform decisions

Musicians can save a tuning for a particular instrument or song by editing
individual strings. Tuning works offline and requires no account.
The React and TypeScript app runs in browsers and Capacitor WebViews.
Web Audio captures PCM through an AudioWorklet with automatic gain, noise
suppression and echo cancellation disabled. The 8192-sample window supports
low bass notes. Permission and audio routing still need platform-specific tests.

### Future migration path to React Native (if ever needed)

Kept cheap by an architectural rule: **`src/core/` must be pure TypeScript — no DOM, no React, no browser APIs.** Pitch math, music theory, tuning models, and analysis logic all live there and would port to React Native unchanged. Enforced with an ESLint import restriction on `src/core/`.

## Stack

- **Vite + React + TypeScript (strict mode)**, `vite-plugin-pwa`
- **Web Audio API + AudioWorklet** for mic capture
- **`pitchy`** (McLeod Pitch Method) for pitch detection
- **Capacitor** for iOS/Android store builds
- **TelemetryDeck** for optional anonymous usage events (no audio, no names). App
  id is `TELEMETRYDECK_APP_ID` at build time. The current privacy policy must be accepted and statistics enabled in Settings. Decided 5 Oct 2026.
  On 30 Dec 2026 we separated [v2 tuning attempts](knowledge/areas/analytics.md)
  from legacy microphone sessions and reviews. An attempt observes one foreground
  tuning context, counts activity from the first signal, and needs three fresh
  confirmed readings within ±8 cents. Renew consent before sending the expanded
  statistics. Keep historical dashboards separate.
- **`@capacitor-community/in-app-review`** for the native rating dialog; PWA shows
  a store-link banner after three in-tune sessions.
- **`@capacitor/haptics`** for the in-tune pulse on iOS and Android (step 10).
  Web uses `navigator.vibrate` and no-ops where the browser has no vibration.
  Decided 15 Oct 2026.
- **No backend.** Custom tunings stored in `localStorage`. Cloud sync can be added later if ever wanted.
- **Vitest** for unit tests (`jsdom`, `@testing-library/react`, v8 coverage ≥ 95%)

## Code quality rules (ruff/complexipy equivalents for TypeScript)

Ruff and complexipy are Python-only tools; the TypeScript equivalents, enforced via a single `npm run check` command (lint + format check + typecheck + tests) suitable for pre-commit and CI:

- **ESLint** with `typescript-eslint` strict-type-checked config (= ruff role)
- **`eslint-plugin-sonarjs`** with `cognitive-complexity: 10` (= complexipy role), plus `complexity` (cyclomatic ≤ 10), `max-lines-per-function: 50`, `max-depth: 3`
- **Prettier** for formatting (= ruff format)
- Rules documented in `.cursor/rules/` so the agent always follows them
- **SDD + TDD** (Linus Torvalds taste + SOLID) is mandatory for every code
  change: spec in types → failing test → smallest implementation → refactor.
  **Edge-case coverage ≥ 80%** (`src/quality/edgeCases.ts`): every feature
  adds its boundaries to that catalog with an automated test.
  Full agent contract: `docs/knowledge/areas/sdd-tdd.md` and
  `.cursor/rules/sdd-tdd.mdc`. SOLID here is layer boundaries and small
  functions, not class hierarchies.

## Architecture

```mermaid
flowchart TD
    Mic[Microphone getUserMedia AGC and noise suppression OFF] --> Worklet[AudioWorklet capture ring buffer]
    Worklet --> Pitch[PitchDetector pitchy MPM window 8192]
    Pitch --> Analyzer[TuningAnalyzer nearest string or analyzeChromatic nearest note]
    Presets[Preset tunings Standard DropD DropC etc] --> Store
    Editor[Custom tuning editor per string note picker] --> Store[TuningStore localStorage]
    Store --> Analyzer
    Analyzer --> UI[Tuner UI Strings or Chromatic tabs gauge and hints]
    UI --> PWA[PWA installable build]
    UI --> Cap[Capacitor iOS and Android store builds]
```

Project layout (portability rule baked in):

- `src/core/music/` — pure functions: note-to-frequency, frequency-to-nearest-note, cents offset
- `src/core/tunings/` — `Tuning` model, built-in presets, analyzer logic
- `src/audio/` — platform adapter: mic capture, AudioWorklet processor, pitchy wrapper
- `src/components/` — tuner gauge, string selector, tuning editor, preset picker
- `src/state/` — app state (active tuning, detected pitch, auto mode)
- `src/storage/` — localStorage persistence behind a small interface

## Implementation milestones

The numbered milestones record the original implementation order. Steps 1–8
and 10 serve as regression criteria. See step 9 for open device checks.

### 1. Scaffold the project

1. Create `~/Projects/anytune`, run `git init`, move the agent workspace into it.
2. Copy this plan into the repo as `docs/DEVELOPMENT_PLAN.md` (architecture, decisions, and the step-by-step breakdown) so other agents and developers work from the same source of truth. Keep it updated as steps complete; a short `AGENTS.md` at the repo root points to it and to the code-style rule.
3. Scaffold with `npm create vite@latest . -- --template react-ts`, then `npm install`.
4. In `tsconfig.json` confirm `"strict": true`; add `"noUncheckedIndexedAccess": true`.
5. Verify `npm run dev` serves the starter page. First commit.

**Done when:** dev server runs, repo has an initial commit including `docs/DEVELOPMENT_PLAN.md` and `AGENTS.md`.

### 2. Code quality tooling

1. Install dev deps: `typescript-eslint`, `eslint-plugin-sonarjs`, `prettier`, `eslint-config-prettier`, `vitest`.
2. Create `eslint.config.js` (flat config): `strictTypeChecked` + `stylisticTypeChecked`, sonarjs `cognitive-complexity: ["error", 10]`, core `complexity: ["error", 10]`, `max-lines-per-function: ["error", 50]`, `max-depth: ["error", 3]`.
3. Add the portability guard: `no-restricted-imports` rule scoped to `src/core/**` forbidding imports of `react`, anything in `src/components`, `src/audio`, and DOM-touching modules.
4. Add `.prettierrc`, and scripts: `lint`, `format:check`, `typecheck` (`tsc --noEmit`), `test`, and `check` that runs all four.
5. Write `.cursor/rules/code-style.md`: functions small and single-purpose, no `any`, prefer pure functions in `core`, every `core` module gets unit tests, run `npm run check` before finishing any task.

**Done when:** `npm run check` passes on the clean scaffold.

### 3. Music theory core (`src/core/music/`)

Pure math, no dependencies — write tests first.

1. `notes.ts`: define `NOTE_NAMES = ["C","C#","D",...,"B"]` and a `Pitch` type `{ note: NoteName; octave: number }`. Implement `pitchToMidi(pitch): number` (C4 = MIDI 60) and `midiToPitch(midi): Pitch`.
2. `frequency.ts`: `midiToFrequency(midi) = 440 * 2^((midi - 69) / 12)` and its inverse `frequencyToMidiFloat(freq)` (returns a float, e.g. 61.3).
3. `cents.ts`: `centsBetween(actualFreq, targetFreq) = 1200 * log2(actual / target)`. Positive = sharp (loosen), negative = flat (tighten).
4. Tests (Vitest): A4 = 440 Hz, E2 ≈ 82.41 Hz, F1 ≈ 43.65 Hz, G#1 ≈ 51.91 Hz (the Demiurge strings), cents symmetry, midi round-trips.

**Done when:** all tests green, functions documented with one-line JSDoc.

### 4. Audio engine (`src/audio/`)

1. `micStream.ts`: request the mic with `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`. Handle denial with a typed error the UI can render. Release tracks and any audio context on startup failure. Offer manual retry after an unsuccessful start.
2. `capture-processor.ts` (AudioWorklet): copy incoming 128-sample frames into a ring buffer; post a `Float32Array` of the latest 8192 samples to the main thread every ~100 ms.
3. `pitchDetector.ts`: wrap `pitchy`'s `PitchDetector.forFloat32Array(8192)`. Return `{ frequency, clarity }`; apply per-band clarity and RMS gates; reject frequencies rounding outside C0–B8. 8192 samples at 48 kHz ≈ 170 ms — enough periods of a 43 Hz F1 for a stable reading.
4. `usePitch.ts` React hook: starts/stops the pipeline, exposes `{ status, frequency, clarity }`, applies a median filter over the last 5 readings to stop needle jitter.

**Done when:** a debug view shows a stable frequency for a played note, including low bass (test with a recording or tone generator at 43.65 Hz).

### 5. Tuning model (`src/core/tunings/` + `src/storage/`)

1. `types.ts` defines the seven instruments and ordered string pitches.
2. `presets.ts` stores the built-in tunings as data.
3. `analyzer.ts` matches the nearest target in cents or analyzes a manually selected string. The in-tune window is ±8 cents.
4. `src/storage/customTuningsStore.ts` exposes the saved tunings and active selection. The v2 file carries `tunings` and `activeId`, with session and legacy recovery. See [storage](knowledge/areas/storage.md).
5. Regression tests cover low bass, reentrant ukulele, different octaves and edits to saved tunings.

**Done when:** tests green; saving/loading a custom tuning survives page reload.

### 6. Tuner UI (`src/components/`, `src/state/`)

1. `src/state/appState.ts`: `useTunerState` composes tuning selection, microphone state and analysis.
2. `TunerGauge.tsx`: needle/arc showing −50..+50 cents, target note in the center, green when in-tune. SVG, with an 80 ms CSS transform and immediate updates for reduced motion. The needle suppresses subpixel jitter without filtering pitch decisions.
3. `StringList.tsx`: one button per string showing its note+octave; highlights the string the analyzer picked in auto mode; in manual mode tapping selects the target string.
4. `NotePicker.tsx`: opens on the second tap of a selected string — pick note name and octave; edits create an unsaved "Custom" copy of the current tuning with a "Save as..." action.
5. `PresetPicker.tsx`: list of built-in presets + saved customs, grouped by instrument.
6. `TuneDirectionHint.tsx`: text like "String 4 (F1): too low — tighten" driven by the analyzer result.
7. Use large touch targets. English and Russian copy lives in `strings.ts`. Both themes use the same CSS tokens.

**Done when:** full flow works in a desktop browser with a real guitar or tone generator: pick preset → edit a string to any note → play → needle and hint respond correctly.

### 7. PWA packaging

1. Add `vite-plugin-pwa`: manifest (name, dark theme color, portrait orientation), generated icons, offline-capable service worker (precache the tuner assets so a network connection is optional).
2. Add an install hint UI for iOS Safari ("Share → Add to Home Screen").
3. Deploy the static build (any static host) so the app is installable from a link — this is the "before the stores" distribution.

**Done when:** app installs to a phone home screen and works offline; mic works from the installed app.

### 8. Capacitor shell (store builds)

1. `npm install @capacitor/core @capacitor/cli`, `npx cap init anystring`, add `android` and `ios` platforms.
2. Android: add `RECORD_AUDIO` permission to the manifest. iOS: add `NSMicrophoneUsageDescription` to `Info.plist`.
3. `npx cap sync && npx cap run android` (emulator) and `npx cap run ios` (simulator) — verify mic capture works inside the webview.
4. GitHub Actions automates signed testing builds. Public release decisions remain separate.

**Done when:** the same web build runs as a native app on both an Android emulator and an iOS simulator with working microphone.

Implemented: `CAP_BUILD=1` switches Vite to a relative base with no service worker,
`npm run cap:sync` stamps iOS versions from `package.json`, rebuilds, and syncs
both projects, and both compile (`xcodebuild` for the simulator, `gradlew
assembleDebug` with JDK 21). Microphone capture inside the webview is still
unverified on real hardware.

**Versioning:** `package.json` `version` + `buildNumber` is the single source.
Android reads it in Gradle; iOS is stamped on `cap:sync`. Settings on device uses
`@capacitor/app` `App.getInfo()` (installed binary); PWA uses the Vite-bundled
values. A push to `master` runs `.github/workflows/version-bump.yml`, which
applies `npm run version:patch` and pushes the result. `minor` / `major` /
`build` stay manual. Store archives are cut from `master` after that commit.

**iPhone Duo:** the binary stays iPhone-only (`TARGETED_DEVICE_FAMILY = 1`).
Full-screen resizing needs the iOS 27.1 SDK (Xcode 27.1, Device Hub).
Local builds with SDK 26.x or 27.0 use the window size alone and return
no hinge regions. TestFlight stays on Xcode 27.1.
The shell does not set `UIRequiresFullScreen`. Landscape is allowed only when the
window's horizontal size class is regular, so current iPhones stay portrait.
Layout is chosen from the window size and, on iOS 27.1+, the hinge reserved
region — not from `UIScreen` or device orientation. Store frames for the outer
display (1398×2034) and inner display (2007×2853, plus landscape 2853×2007)
come from `npm run screenshots:store`.

**Store upload:** GitHub Actions (`.github/workflows/store-release.yml`), not
Fastlane. After CI succeeds on `master`, the workflow uploads the version-bump
commit: Xcode `exportArchive` (`destination: upload`) to TestFlight, and
`gradlew bundleRelease` plus `r0adkll/upload-google-play` to the Play internal
track.

### 9. Polish

1. Test on at least one real Android and one real iOS phone: noisy room, quiet room, low bass strings.
2. Tune thresholds (clarity cutoff, in-tune cents window, median filter length) based on real testing.
3. Ensure `npm run check` is green; review test coverage of `src/core/`.

### 10. Autostart, haptic lock, string checkmarks

#### Behavior

- In tune means `|cents| ≤ IN_TUNE_CENTS` (8), on the **displayed** analysis
  after `useStableAnalysis`. A raw reading that falls through the target
  (previous cents from −8 through +20, then at least −20 and below −8) also checks that
  string. Do not invent a third threshold.
- Checkmarks are for this sitting only. No new `localStorage` key. They reset
  when the tuning identity changes: `tuning.id` plus the MIDI of every string,
  so a draft edit clears them too.
- A check stays on after the string leaves in-tune. It means “reached in tune”,
  not “is in tune right now”.
- The haptic is a rising edge. It fires when a string enters in-tune, stays
  quiet while that string is held there, and may fire again only after the
  displayed direction leaves in-tune. The check does not clear on that re-arm.
- Chromatic mode has no string list: no checks, no haptic.
- Only the analyzed `stringIndex` is marked. Two strings on the same pitch do
  not both get a check.
- The reference-tone pitch gate stays in front of this. A preview tone must
  not mark or pulse a string. A failed resume or stalled render clock gets
  one fresh graph per tap. Only the current preview may retract its own
  suppression on a stall. Release preview audio on return or after 30 s idle.
- Listening starts automatically. Settings controls the haptic pulse and note preview.
- Mic constraints do not change: AGC, noise suppression, and echo cancellation
  stay off. The pitch window stays 8192.
- Haptics dependency is `@capacitor/haptics` (see Stack). Do not add another
  vibration library.

#### Autostart

Pure predicate, unit-tested, then called from the mic hook:

```ts
type AutoStartInput = {
  status: 'idle' | 'starting' | 'listening' | 'error'
  stoppedByUser: boolean
}

function shouldAutoStart(input: AutoStartInput): boolean
```

True only when `status === 'idle'` and `stoppedByUser` is false.

- On mount, if `shouldAutoStart`, call the existing `start` once.
- `stoppedByUser` is memory only. Stop sets it. It resets when the page loads
  again, so the next open listens.
- Do not start again after Stop until that reload.
- During `starting`, Cancel releases acquired tracks and the audio context,
  even if worklet setup is pending. If permission arrives later, stop the new
  tracks immediately. Offer a manual Start after cancellation.
- Show Stop only while `listening`. Returning from the permission prompt
  must not open a second microphone, even after a long absence.
- `error` (denied, missing mic): do nothing. The existing error copy and the
  Start button stay. No retry timer.
- iOS may reject `getUserMedia` without a user gesture on the first launch.
  That rejection is the existing error path. Leave Start on screen. Do not
  loop. Do not add a native `AVAudioEngine` in this PR.
- Background resume already restarts an active session. It must not restart a
  session the user stopped.

#### String lock

Pure module `src/core/tunings/stringLock.ts` plus `stringLock.test.ts`.

```ts
type StringLockState = {
  tuningKey: string
  checked: readonly number[]
  holding: number | null
}

type StringLockInput = {
  tuningKey: string
  screen: 'strings' | 'chromatic'
  stringIndex: number | null
  inTune: boolean
}

type StringLockStep = {
  state: StringLockState
  pulse: boolean
}

function stepStringLock(state: StringLockState, input: StringLockInput): StringLockStep
```

`tuningKey` is `id` plus MIDI numbers. A key change returns empty `checked`,
`holding: null`, `pulse: false`.

Otherwise:

| Input                                | checked              | holding    | pulse |
| ------------------------------------ | -------------------- | ---------- | ----- |
| chromatic, or `stringIndex === null` | unchanged            | `null`     | false |
| in tune, index already `holding`     | unchanged            | same index | false |
| in tune, index not `holding`         | add index if missing | that index | true  |
| not in tune                          | unchanged            | `null`     | false |

Wire the step from tuner state off the displayed string analysis. Call the
platform pulse only when `pulse` is true. One call per step, not per render.

#### Haptic adapter

`src/platform/hapticPulse.ts`. Native: `Haptics.impact` light. Web:
`navigator.vibrate(20)` when the function exists. Missing API or a thrown
native call: return without throwing. Core must not import this module.

`npx cap sync` so the plugin is in the iOS and Android projects. Commit that
sync output (`Package.swift`, Android Gradle includes).

#### Checkmark UI

`StringList` receives `checked: readonly number[]`. The button name stays
`1 E2` until that string is checked, then `1 E2, in tune`. The note label
stays. Add a green check that is not the only signal (the name change is).
Do not replace the active or manual highlight. Chromatic screen renders no
string list, so it needs no check UI.

Copy for the suffix lives in `src/components/strings.ts` (`in tune` already
exists as `UI.inTune`).

#### Edge cases

Add these to `src/quality/edgeCases.ts` and name a test with each id:

| Id                     | Expected                                                     |
| ---------------------- | ------------------------------------------------------------ |
| `EC-autostart-idle`    | idle and not stopped → start                                 |
| `EC-autostart-stopped` | after Stop → do not start                                    |
| `EC-autostart-busy`    | starting or listening → do not start again                   |
| `EC-autostart-denied`  | error → do not start again                                   |
| `EC-lock-first`        | first in-tune on a string checks it and pulses               |
| `EC-lock-hold`         | staying in tune does not pulse again                         |
| `EC-lock-rearm`        | leaving in tune, then returning, pulses again; check remains |
| `EC-lock-switch`       | a different string can check and pulse on its own            |
| `EC-lock-chromatic`    | chromatic changes nothing and does not pulse                 |
| `EC-lock-silent`       | null string index clears the hold and does not pulse         |
| `EC-lock-tuning`       | a new tuning key clears checks                               |
| `EC-lock-duplicate`    | only the analyzed index is checked                           |
| `EC-haptic-missing`    | no `vibrate` and no native plugin → no throw                 |

#### Regression checks

Playwright uses a synthetic microphone. A granted microphone shows **Stop**
on first launch. Denied access shows **Start tuning** and a single error.
The marketing page never starts capture. Session checks remain in memory.

#### Done when

- `npm run check` is green, including the new edge-case ids.
- Opening the tuner with a granted mic shows Stop without a tap.
- Stop stays stopped until manual restart or reload.
- A denied mic shows the current error once.
- On the Strings screen, the first stable in-tune locks a check on that
  string and one haptic pulse if enabled. A held note does not pulse again.
- Changing preset or editing a string pitch clears the checks.
- Chromatic does neither.

## Manual string warning

A confirmed pitch within 35 cents of another open target or a different octave of the selected pitch hides manual direction and neutralizes the needle until confirmed. This leaves a 30-cent gap between semitone bands and preserves the ±8-cent tuning criterion.

## Capo

In the tuning picker guitar and ukulele can shift sounding targets by 0–12 semitones, limited by the highest supported note. Selection stays local to the current run. Changing instrument or exceeding the range resets it.

## Intonation check

The tuning picker offers a repeatable fret 12 check for guitar, bass and ukulele with separate, local results for each string.
