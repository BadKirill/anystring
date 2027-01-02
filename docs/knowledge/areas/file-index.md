# Complete file index

Tags: `inventory`, `files`  
Purpose: locate any project file without scanning the tree. Excludes
`node_modules/`, `dist/`, lockfile blob, binary assets details.

## Agent & docs

| Path                                       | Purpose                             |
| ------------------------------------------ | ----------------------------------- |
| `AGENTS.md`                                | Agent workflow, stack, hard rules   |
| `README.md`                                | Human project intro                 |
| `docs/DEVELOPMENT_PLAN.md`                 | Architecture decisions + roadmap    |
| `docs/CI.md`                               | CI/CD explanation                   |
| `docs/knowledge/AGENT_PROTOCOL.md`         | Portable protocol (all agent tools) |
| `docs/knowledge/INDEX.md`                  | Agent selective-reading entry       |
| `docs/knowledge/CATALOG.md`                | Human catalog (wiki Home)           |
| `docs/knowledge/graph.json`                | Machine knowledge graph             |
| `docs/knowledge/areas/*.md`                | Area deep-dives                     |
| `AGENTS.md` / `CLAUDE.md` / `llms.txt`     | Non-Cursor agent entry points       |
| `.github/copilot-instructions.md`          | GitHub Copilot                      |
| `.cursor/rules/code-style.md`              | Always-on style rule                |
| `.cursor/rules/sdd-tdd.mdc`                | Always-on SDD+TDD / Linus / SOLID   |
| `.cursor/rules/knowledge-graph.mdc`        | Selective reading + wiki sync rule  |
| `.cursor/skills/knowledge-lookup/SKILL.md` | Lookup agent skill                  |

## Config / root

| Path                              | Purpose                 |
| --------------------------------- | ----------------------- |
| `package.json`                    | Scripts & deps          |
| `package-lock.json`               | Lockfile                |
| `eslint.config.js`                | Lint + core portability |
| `vite.config.ts`                  | Vite, PWA, Vitest       |
| `playwright.config.ts`            | E2E                     |
| `playwright.store.config.ts`      | Store screenshot config |
| `capacitor.config.ts`             | Capacitor app id/name   |
| `tsconfig.json`                   | Solution                |
| `tsconfig.app.json`               | App TS                  |
| `tsconfig.node.json`              | Node/tooling TS         |
| `.prettierrc` / `.prettierignore` | Format                  |
| `.gitignore`                      | Ignores                 |
| `index.html`                      | Marketing landing       |
| `app/index.html`                  | Tuner SPA shell         |

## CI

| Path                                   | Purpose                                   |
| -------------------------------------- | ----------------------------------------- |
| `.github/workflows/ci.yml`             | Eight CI jobs including knowledge         |
| `.github/workflows/deploy.yml`         | WebKit verification, Pages and live smoke |
| `.github/workflows/version-bump.yml`   | Patch + build bump on `master`            |
| `.github/workflows/knowledge-wiki.yml` | Manual GitHub/Notion wiki sync            |

## `src/` entry

| Path                            | Purpose                    |
| ------------------------------- | -------------------------- |
| `src/main.tsx`                  | React mount + PWA register |
| `src/App.tsx` / `App.test.tsx`  | Screen composition         |
| `src/App.gauge.test.tsx`        | In-tune / chromatic gauge  |
| `src/App.css` / `src/index.css` | Styles                     |
| `src/vite-env.d.ts`             | Vite types                 |

## `src/core/music/`

| Path                                 | Purpose                 |
| ------------------------------------ | ----------------------- |
| `notes.ts` / `notes.test.ts`         | Note names, Pitch, MIDI |
| `frequency.ts` / `frequency.test.ts` | Hz ↔ MIDI               |
| `cents.ts` / `cents.test.ts`         | Cents offset            |
| `index.ts`                           | Barrel                  |

## `src/core/signal/`

| Path                              | Purpose                        |
| --------------------------------- | ------------------------------ |
| `pitchStabilizer.ts` / `.test.ts` | Display stabilizer             |
| `pluckVoice.ts`                   | Plucked and bowed tone recipes |
| `pluckedTone.ts` / `.test.ts`     | Pluck synthesis                |

## `src/core/tunings/`

| Path                         | Purpose                       |
| ---------------------------- | ----------------------------- |
| `types.ts`                   | Tuning types                  |
| `presets.ts` / `.test.ts`    | Built-in tunings              |
| `analyzer.ts` / `.test.ts`   | Nearest string + cents        |
| `custom.ts` / `.test.ts`     | Draft / My tunings predicates |
| `stringLock.ts` / `.test.ts` | Session checks + haptic edge  |
| `index.ts`                   | Barrel                        |

## `src/audio/`

| Path                            | Purpose                   |
| ------------------------------- | ------------------------- |
| `micStream.ts`                  | getUserMedia + session    |
| `capture-processor.ts`          | AudioWorklet processor    |
| `pitchDetector.ts` / `.test.ts` | pitchy wrapper            |
| `micWindowHandler.ts`           | Median / jump gate        |
| `micSessionControl.ts`          | Start/stop orchestration  |
| `useMicControls.ts`             | Mic controls hook         |
| `autoStart.ts`                  | `shouldAutoStart`         |
| `usePitch.ts`                   | Public pitch hook         |
| `pitchState.ts`                 | Status types              |
| `pitchGate.ts`                  | Suppress during reference |
| `referenceTone.ts`              | Play reference pitch      |
| `appResume.ts`                  | Visibility resume         |
| `audioContextResume.ts`         | Bounded resume / rebuild  |
| `worklet-types.d.ts`            | Types                     |

## `src/platform/`

| Path                          | Purpose                                           |
| ----------------------------- | ------------------------------------------------- |
| `runtime.ts`                  | `isNativePlatform()`                              |
| `audioSession.ts`             | Silent switch; earpiece → speaker while listening |
| `appVersion.ts` / `.test.ts`  | Installed vs bundled version                      |
| `hapticPulse.ts` / `.test.ts` | In-tune pulse (native + web)                      |

## `src/components/`

| Path                                           | Purpose              |
| ---------------------------------------------- | -------------------- |
| `TunerGauge.tsx`                               | Needle gauge         |
| `StringList.tsx`                               | Strings UI           |
| `stringRailOverflow.ts` / `.test.ts`           | Overflow rail math   |
| `reviveOverflowScroll.ts` / `.test.ts`         | Resume scroll freeze |
| `useStringRailScroll.ts`                       | String row scroll    |
| `TuneDirectionHint.tsx`                        | Hint / errors        |
| `PresetPicker.tsx`                             | Tuning picker        |
| `CustomTuningList.tsx` / `CustomTuningRow.tsx` | My tunings rows      |
| `NotePicker.tsx`                               | Note/octave picker   |
| `Sheet.tsx`                                    | Modal sheet          |
| `SwipeableRow.tsx` / `useSwipeOffset.ts`       | Swipe actions        |
| `TextField.tsx`                                | Text input           |
| `InstallHint.tsx`                              | PWA install tip      |
| `AboutSheet.tsx`                               | Settings sheet       |
| `useUi.ts`                                     | Locale copy          |
| `useLockBodyScroll.ts`                         | Scroll lock          |
| `strings.ts`                                   | EN/RU copy           |

## `src/state/`

| Path                     | Purpose                  |
| ------------------------ | ------------------------ |
| `appState.ts`            | `useTunerState`          |
| `useSavedTunings.ts`     | Saved list hook          |
| `useStableAnalysis.ts`   | Stabilized analysis      |
| `useStringLock.ts`       | Checkmarks + haptic edge |
| `usePreferences.ts`      | Settings snapshot        |
| `customTuningActions.ts` | Action factories         |
| `tuningDefaults.ts`      | Default tuning           |

## `src/storage/`

| Path                                 | Purpose                                            |
| ------------------------------------ | -------------------------------------------------- |
| `customTuningsStore.ts` / `.test.ts` | Persistence API                                    |
| `tuningData.ts`                      | Tuning validation and identity                     |
| `tuningSnapshot.ts`                  | v2 snapshots, active selection and legacy recovery |
| `preferencesStore.ts`                | Settings key                                       |

## `src/test/`

| Path                  | Purpose                         |
| --------------------- | ------------------------------- |
| `vitest.setup.ts`     | jsdom polyfills, RTL cleanup    |
| `fakeAudioContext.ts` | Web Audio / MediaStream doubles |
| `memoryStorage.ts`    | In-memory `localStorage`        |

## E2E & scripts / public

| Path                              | Purpose                  |
| --------------------------------- | ------------------------ |
| `e2e/helpers.ts`                  | Mic stubs & waits        |
| `e2e/about.spec.ts`               | About version            |
| `e2e/landing.spec.ts`             | Landing → /app           |
| `e2e/smoke.spec.ts`               | Live smoke               |
| `e2e/tuner.spec.ts`               | Tuner flow               |
| `e2e/mic-permissions.spec.ts`     | Mic deny / missing copy  |
| `e2e/reference-tone.spec.ts`      | String/note reference    |
| `e2e/background-resume.spec.ts`   | Long-background recovery |
| `e2e/custom-tuning.spec.ts`       | Custom save              |
| `e2e/ukulele.spec.ts`             | Instrument cards         |
| `e2e/bowed.spec.ts`               | Bowed-string presets     |
| `e2e/string-list.spec.ts`         | One-row string rail      |
| `e2e/stop-tuning.spec.ts`         | Stop listening           |
| `e2e/store/screenshots.spec.ts`   | Store listing PNGs       |
| `e2e/store/marketingFrame.ts`     | Store shot compositor    |
| `scripts/generate-icons.mjs`      | Icons                    |
| `scripts/appReleaseVersion.ts`    | Version SSOT logic       |
| `scripts/resolveReleaseCommit.ts` | Store-release commit     |
| `scripts/stampNativeVersion.ts`   | Stamp iOS versions       |
| `scripts/bumpAppVersion.ts`       | `npm run version:*`      |
| `scripts/check-knowledge.mjs`     | Knowledge integrity      |
| `scripts/refresh-file-index.mjs`  | Auto inventory           |
| `scripts/sync-knowledge-wiki.mjs` | GitHub Wiki sync         |
| `scripts/sync-notion-wiki.mjs`    | Notion Wiki sync         |
| `scripts/maestro-android.sh`      | Android Maestro runner   |
| `scripts/maestroAndroid.test.ts`  | Native failure handling  |
| `.maestro/android-modes.yaml`     | Android mode transitions |
| `scripts/native-e2e.sh`           | Maestro native e2e       |
| `store/play-listing/COPY.md`      | Play Console listing     |
| `public/*`                        | PWA icons / svg          |

## When to update this page

Any added/removed/renamed source or config file in the repo (non-generated).
`npm run knowledge:check` fails if a `src/` file is missing here.

## See also

- [INDEX.md](../INDEX.md) · [architecture.md](architecture.md)

## Auto inventory

<!-- AUTO:FILE-INDEX:START -->

_Generated by `npm run knowledge:refresh`. Do not edit between markers._

### Source (`src/`)

| Path                                          | Notes |
| --------------------------------------------- | ----- |
| `src/App.css`                                 |       |
| `src/App.gauge.test.tsx`                      |       |
| `src/App.test.tsx`                            |       |
| `src/App.tsx`                                 |       |
| `src/audio/accuracy.recordings.test.ts`       |       |
| `src/audio/adaptive.recordings.test.ts`       |       |
| `src/audio/appResume.test.ts`                 |       |
| `src/audio/appResume.ts`                      |       |
| `src/audio/audioContextResume.test.ts`        |       |
| `src/audio/audioContextResume.ts`             |       |
| `src/audio/autoStart.test.ts`                 |       |
| `src/audio/autoStart.ts`                      |       |
| `src/audio/capture-processor.test.ts`         |       |
| `src/audio/capture-processor.ts`              |       |
| `src/audio/captureHealth.ts`                  |       |
| `src/audio/inputAdvice.ts`                    |       |
| `src/audio/micSessionControl.test.ts`         |       |
| `src/audio/micSessionControl.ts`              |       |
| `src/audio/micStream.test.ts`                 |       |
| `src/audio/micStream.ts`                      |       |
| `src/audio/micWindowHandler.test.ts`          |       |
| `src/audio/micWindowHandler.ts`               |       |
| `src/audio/pitchCorrelation.test.ts`          |       |
| `src/audio/pitchCorrelation.ts`               |       |
| `src/audio/pitchDetector.recordings.test.ts`  |       |
| `src/audio/pitchDetector.test.ts`             |       |
| `src/audio/pitchDetector.ts`                  |       |
| `src/audio/pitchGate.test.ts`                 |       |
| `src/audio/pitchGate.ts`                      |       |
| `src/audio/pitchProcessor.test.ts`            |       |
| `src/audio/pitchProcessor.ts`                 |       |
| `src/audio/pitchState.ts`                     |       |
| `src/audio/pitchStep.ts`                      |       |
| `src/audio/pitchWorker.ts`                    |       |
| `src/audio/recordedStrings.test.ts`           |       |
| `src/audio/referenceTone.test.ts`             |       |
| `src/audio/referenceTone.ts`                  |       |
| `src/audio/room.recordings.test.ts`           |       |
| `src/audio/ukuleleBowed.recordings.test.ts`   |       |
| `src/audio/useMicControls.test.ts`            |       |
| `src/audio/useMicControls.ts`                 |       |
| `src/audio/usePitch.test.ts`                  |       |
| `src/audio/usePitch.ts`                       |       |
| `src/audio/worklet-types.d.ts`                |       |
| `src/components/AboutSheet.test.tsx`          |       |
| `src/components/AboutSheet.tsx`               |       |
| `src/components/CapoControl.test.tsx`         |       |
| `src/components/CapoControl.tsx`              |       |
| `src/components/ConcertPitchControl.tsx`      |       |
| `src/components/CustomTuningList.test.tsx`    |       |
| `src/components/CustomTuningList.tsx`         |       |
| `src/components/CustomTuningRow.tsx`          |       |
| `src/components/GuidedHint.test.tsx`          |       |
| `src/components/GuidedHint.tsx`               |       |
| `src/components/InstallHint.test.tsx`         |       |
| `src/components/InstallHint.tsx`              |       |
| `src/components/IntonationSheet.test.tsx`     |       |
| `src/components/IntonationSheet.tsx`          |       |
| `src/components/NotePicker.test.tsx`          |       |
| `src/components/NotePicker.tsx`               |       |
| `src/components/PresetPicker.test.tsx`        |       |
| `src/components/PresetPicker.tsx`             |       |
| `src/components/PrivacyNotice.test.tsx`       |       |
| `src/components/PrivacyNotice.tsx`            |       |
| `src/components/ReviewPrompt.test.tsx`        |       |
| `src/components/ReviewPrompt.tsx`             |       |
| `src/components/Sheet.test.tsx`               |       |
| `src/components/Sheet.tsx`                    |       |
| `src/components/StringGuard.test.tsx`         |       |
| `src/components/StringGuard.tsx`              |       |
| `src/components/StringList.test.tsx`          |       |
| `src/components/StringList.tsx`               |       |
| `src/components/SwipeableRow.test.tsx`        |       |
| `src/components/SwipeableRow.tsx`             |       |
| `src/components/TextField.test.tsx`           |       |
| `src/components/TextField.tsx`                |       |
| `src/components/TuneDirectionHint.test.tsx`   |       |
| `src/components/TuneDirectionHint.tsx`        |       |
| `src/components/TunerGauge.test.tsx`          |       |
| `src/components/TunerGauge.tsx`               |       |
| `src/components/reviveOverflowScroll.test.ts` |       |
| `src/components/reviveOverflowScroll.ts`      |       |
| `src/components/stringRailOverflow.test.ts`   |       |
| `src/components/stringRailOverflow.ts`        |       |
| `src/components/strings.test.ts`              |       |
| `src/components/strings.ts`                   |       |
| `src/components/tunerLayout.test.ts`          |       |
| `src/components/tunerLayout.ts`               |       |
| `src/components/useLockBodyScroll.test.ts`    |       |
| `src/components/useLockBodyScroll.ts`         |       |
| `src/components/useStringRailScroll.test.tsx` |       |
| `src/components/useStringRailScroll.ts`       |       |
| `src/components/useSwipeOffset.ts`            |       |
| `src/components/useTunerLayout.ts`            |       |
| `src/components/useUi.ts`                     |       |
| `src/core/analytics/attempt.test.ts`          |       |
| `src/core/analytics/attempt.ts`               |       |
| `src/core/analytics/events.test.ts`           |       |
| `src/core/analytics/events.ts`                |       |
| `src/core/analytics/index.ts`                 |       |
| `src/core/analytics/observe.test.ts`          |       |
| `src/core/analytics/observe.ts`               |       |
| `src/core/music/cents.test.ts`                |       |
| `src/core/music/cents.ts`                     |       |
| `src/core/music/frequency.test.ts`            |       |
| `src/core/music/frequency.ts`                 |       |
| `src/core/music/index.ts`                     |       |
| `src/core/music/nearestNote.test.ts`          |       |
| `src/core/music/nearestNote.ts`               |       |
| `src/core/music/notes.test.ts`                |       |
| `src/core/music/notes.ts`                     |       |
| `src/core/preferences.test.ts`                |       |
| `src/core/preferences.ts`                     |       |
| `src/core/review/index.ts`                    |       |
| `src/core/review/policy.test.ts`              |       |
| `src/core/review/policy.ts`                   |       |
| `src/core/review/session.test.ts`             |       |
| `src/core/review/session.ts`                  |       |
| `src/core/signal/pitchStabilizer.test.ts`     |       |
| `src/core/signal/pitchStabilizer.ts`          |       |
| `src/core/signal/pluckVoice.ts`               |       |
| `src/core/signal/pluckedTone.test.ts`         |       |
| `src/core/signal/pluckedTone.ts`              |       |
| `src/core/signal/targetPass.test.ts`          |       |
| `src/core/signal/targetPass.ts`               |       |
| `src/core/tunings/analyzer.test.ts`           |       |
| `src/core/tunings/analyzer.ts`                |       |
| `src/core/tunings/capo.test.ts`               |       |
| `src/core/tunings/capo.ts`                    |       |
| `src/core/tunings/custom.test.ts`             |       |
| `src/core/tunings/custom.ts`                  |       |
| `src/core/tunings/guided.test.ts`             |       |
| `src/core/tunings/guided.ts`                  |       |
| `src/core/tunings/index.ts`                   |       |
| `src/core/tunings/intonation.test.ts`         |       |
| `src/core/tunings/intonation.ts`              |       |
| `src/core/tunings/presets.test.ts`            |       |
| `src/core/tunings/presets.ts`                 |       |
| `src/core/tunings/stringLock.test.ts`         |       |
| `src/core/tunings/stringLock.ts`              |       |
| `src/core/tunings/stringWarning.test.ts`      |       |
| `src/core/tunings/stringWarning.ts`           |       |
| `src/core/tunings/types.test.ts`              |       |
| `src/core/tunings/types.ts`                   |       |
| `src/guard.test.tsx`                          |       |
| `src/index.css`                               |       |
| `src/main.tsx`                                |       |
| `src/platform/appVersion.test.ts`             |       |
| `src/platform/appVersion.ts`                  |       |
| `src/platform/audioSession.test.ts`           |       |
| `src/platform/audioSession.ts`                |       |
| `src/platform/documentPreferences.ts`         |       |
| `src/platform/fold.test.ts`                   |       |
| `src/platform/fold.ts`                        |       |
| `src/platform/hapticPulse.test.ts`            |       |
| `src/platform/hapticPulse.ts`                 |       |
| `src/platform/reviewPrompt.test.ts`           |       |
| `src/platform/reviewPrompt.ts`                |       |
| `src/platform/runtime.test.ts`                |       |
| `src/platform/runtime.ts`                     |       |
| `src/platform/storeLinks.ts`                  |       |
| `src/platform/telemetryClient.test.ts`        |       |
| `src/platform/telemetryClient.ts`             |       |
| `src/quality/edgeCaseCoverage.ts`             |       |
| `src/quality/edgeCases.test.ts`               |       |
| `src/quality/edgeCases.ts`                    |       |
| `src/state/analyticsSink.test.ts`             |       |
| `src/state/analyticsSink.ts`                  |       |
| `src/state/appState.test.ts`                  |       |
| `src/state/appState.ts`                       |       |
| `src/state/attemptTelemetry.test.ts`          |       |
| `src/state/captureHealth.test.ts`             |       |
| `src/state/customTuningActions.test.ts`       |       |
| `src/state/customTuningActions.ts`            |       |
| `src/state/tuningDefaults.test.ts`            |       |
| `src/state/tuningDefaults.ts`                 |       |
| `src/state/usagePrivacy.test.ts`              |       |
| `src/state/useAttemptTelemetry.ts`            |       |
| `src/state/useDocumentPreferences.test.tsx`   |       |
| `src/state/useGuidedTuning.ts`                |       |
| `src/state/usePreferences.ts`                 |       |
| `src/state/useSavedTunings.test.ts`           |       |
| `src/state/useSavedTunings.ts`                |       |
| `src/state/useStableAnalysis.test.ts`         |       |
| `src/state/useStableAnalysis.ts`              |       |
| `src/state/useStringLock.test.ts`             |       |
| `src/state/useStringLock.ts`                  |       |
| `src/state/useTargetPass.ts`                  |       |
| `src/state/useUsageTelemetry.test.ts`         |       |
| `src/state/useUsageTelemetry.ts`              |       |
| `src/storage/customTuningsStore.test.ts`      |       |
| `src/storage/customTuningsStore.ts`           |       |
| `src/storage/preferencesStore.test.ts`        |       |
| `src/storage/preferencesStore.ts`             |       |
| `src/storage/privacyNotice.test.ts`           |       |
| `src/storage/privacyNotice.ts`                |       |
| `src/storage/telemetryStore.test.ts`          |       |
| `src/storage/telemetryStore.ts`               |       |
| `src/storage/tuningData.ts`                   |       |
| `src/storage/tuningSnapshot.ts`               |       |
| `src/test/audioBenchmark.test.ts`             |       |
| `src/test/audioMetrics.test.ts`               |       |
| `src/test/audioMetrics.ts`                    |       |
| `src/test/calibration.ts`                     |       |
| `src/test/fakeAudioContext.ts`                |       |
| `src/test/memoryStorage.ts`                   |       |
| `src/test/recording.ts`                       |       |
| `src/test/recordingConditions.ts`             |       |
| `src/test/recordingCorpus.ts`                 |       |
| `src/test/room.ts`                            |       |
| `src/test/vitest.setup.ts`                    |       |
| `src/vite-env.d.ts`                           |       |

### E2E

| Path                            | Notes |
| ------------------------------- | ----- |
| `e2e/about-analytics.spec.ts`   |       |
| `e2e/about.spec.ts`             |       |
| `e2e/adaptive.spec.ts`          |       |
| `e2e/background-resume.spec.ts` |       |
| `e2e/bowed.spec.ts`             |       |
| `e2e/capo.spec.ts`              |       |
| `e2e/capture-lifetime.spec.ts`  |       |
| `e2e/concert-pitch.spec.ts`     |       |
| `e2e/custom-tuning.spec.ts`     |       |
| `e2e/guided.spec.ts`            |       |
| `e2e/help.spec.ts`              |       |
| `e2e/helpers.ts`                |       |
| `e2e/intonation.spec.ts`        |       |
| `e2e/landing.spec.ts`           |       |
| `e2e/mic-permissions.spec.ts`   |       |
| `e2e/privacy-notice.spec.ts`    |       |
| `e2e/reference-tone.spec.ts`    |       |
| `e2e/review-prompt.spec.ts`     |       |
| `e2e/smoke.spec.ts`             |       |
| `e2e/stop-tuning.spec.ts`       |       |
| `e2e/store/marketingFrame.ts`   |       |
| `e2e/store/screenshots.spec.ts` |       |
| `e2e/string-list.spec.ts`       |       |
| `e2e/telemetry.spec.ts`         |       |
| `e2e/tuner.spec.ts`             |       |
| `e2e/ukulele.spec.ts`           |       |
| `e2e/worker.spec.ts`            |       |

### Scripts

| Path                                | Notes |
| ----------------------------------- | ----- |
| `scripts/appReleaseVersion.test.ts` |       |
| `scripts/appReleaseVersion.ts`      |       |
| `scripts/audio-quality.sh`          |       |
| `scripts/bumpAppVersion.ts`         |       |
| `scripts/check-knowledge.mjs`       |       |
| `scripts/compareLifetime.ts`        |       |
| `scripts/comparePerformance.ts`     |       |
| `scripts/deviceProfile.test.ts`     |       |
| `scripts/deviceProfile.ts`          |       |
| `scripts/generate-icons.mjs`        |       |
| `scripts/iosSceneLaunch.test.ts`    |       |
| `scripts/lifetime.sh`               |       |
| `scripts/lifetimeMetrics.test.ts`   |       |
| `scripts/lifetimeMetrics.ts`        |       |
| `scripts/lifetimeProbe.ts`          |       |
| `scripts/maestro-android.sh`        |       |
| `scripts/maestroAndroid.test.ts`    |       |
| `scripts/native-e2e.sh`             |       |
| `scripts/performance.sh`            |       |
| `scripts/playbackMetrics.test.ts`   |       |
| `scripts/playbackMetrics.ts`        |       |
| `scripts/prepareProfile.ts`         |       |
| `scripts/printStoreRatings.ts`      |       |
| `scripts/profile-device.sh`         |       |
| `scripts/profile-ios.sh`            |       |
| `scripts/profileAndroid.ts`         |       |
| `scripts/profileBrowser.ts`         |       |
| `scripts/profilePage.ts`            |       |
| `scripts/profileSimulator.ts`       |       |
| `scripts/publishStoreRatings.ts`    |       |
| `scripts/refresh-file-index.mjs`    |       |
| `scripts/resolveReleaseCommit.ts`   |       |
| `scripts/stampNativeVersion.ts`     |       |
| `scripts/storeRatings.test.ts`      |       |
| `scripts/storeRatings.ts`           |       |
| `scripts/storeTelemetry.test.ts`    |       |
| `scripts/storeTelemetry.ts`         |       |
| `scripts/sync-knowledge-wiki.mjs`   |       |
| `scripts/sync-notion-wiki.mjs`      |       |

### Workflows

| Path                                   | Notes |
| -------------------------------------- | ----- |
| `.github/workflows/ci.yml`             |       |
| `.github/workflows/deploy.yml`         |       |
| `.github/workflows/ios-startup.yml`    |       |
| `.github/workflows/knowledge-wiki.yml` |       |
| `.github/workflows/store-ratings.yml`  |       |
| `.github/workflows/store-release.yml`  |       |
| `.github/workflows/tuner-lifetime.yml` |       |
| `.github/workflows/version-bump.yml`   |       |

### Knowledge tree

| Path                                         | Notes |
| -------------------------------------------- | ----- |
| `docs/knowledge/AGENT_PROTOCOL.md`           |       |
| `docs/knowledge/CATALOG.md`                  |       |
| `docs/knowledge/INDEX.md`                    |       |
| `docs/knowledge/areas/analytics.md`          |       |
| `docs/knowledge/areas/architecture.md`       |       |
| `docs/knowledge/areas/audio.md`              |       |
| `docs/knowledge/areas/ci-cd.md`              |       |
| `docs/knowledge/areas/components.md`         |       |
| `docs/knowledge/areas/core-music.md`         |       |
| `docs/knowledge/areas/core-signal.md`        |       |
| `docs/knowledge/areas/core-tunings.md`       |       |
| `docs/knowledge/areas/file-index.md`         |       |
| `docs/knowledge/areas/native-shell.md`       |       |
| `docs/knowledge/areas/patterns-and-rules.md` |       |
| `docs/knowledge/areas/sdd-tdd.md`            |       |
| `docs/knowledge/areas/state.md`              |       |
| `docs/knowledge/areas/storage.md`            |       |
| `docs/knowledge/areas/testing.md`            |       |
| `docs/knowledge/areas/tooling.md`            |       |
| `docs/knowledge/graph.json`                  |       |

### Root / agent entry

| Path                              | Notes |
| --------------------------------- | ----- |
| `package.json`                    |       |
| `vite.config.ts`                  |       |
| `playwright.config.ts`            |       |
| `eslint.config.js`                |       |
| `tsconfig.json`                   |       |
| `tsconfig.app.json`               |       |
| `tsconfig.node.json`              |       |
| `index.html`                      |       |
| `AGENTS.md`                       |       |
| `CLAUDE.md`                       |       |
| `llms.txt`                        |       |
| `README.md`                       |       |
| `.github/copilot-instructions.md` |       |

<!-- AUTO:FILE-INDEX:END -->
