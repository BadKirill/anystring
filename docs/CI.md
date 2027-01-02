# CI/CD pipeline

Every push and pull request runs ten shared **CI** checks. Pull requests add recorded audio and Chromium playback comparisons.

| Job                          | What it runs                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| Lint (ESLint)                | `npm run lint`                                                                              |
| Format (Prettier)            | `npm run format:check`                                                                      |
| Typecheck (TypeScript)       | `npm run typecheck`                                                                         |
| Unit tests (Vitest)          | `npm run test` (95% coverage)                                                               |
| Knowledge graph              | `npm run knowledge:check`                                                                   |
| E2E (Playwright local)       | `npm run test:e2e` against dev server                                                       |
| Android build and unit tests | Native web build, Capacitor sync, Gradle `testDebugUnitTest assembleDebug`                  |
| Maestro Android (two jobs)   | The same debug APK on two clean emulators with different WebView versions                   |
| Production WebKit smoke      | `npx playwright test --config playwright.webkit.config.ts` against a fresh production build |

### Chromium playback performance (pull requests)

Run `npm run test:performance -- origin/master` with Playwright Chromium
installed. CI compares the merge commit to its first parent. Only `app/`
and `src/` vary. Both builds use the current Vite config, dependencies,
public assets, [device probe](knowledge/areas/testing.md#device-profiling)
and two WAVs. Each run starts a fresh Chromium process on the Pixel 7
preset, using loopback port 4197. Run order is base, PR, PR, base.
Each run plays 12 alternating E2 and A2 plucks. Set `PROFILE_ROUNDS`
for local experiments.

The job fails on an increase in total missed hints or paints across both
runs. Timing and CPU checks require an increase above **both** limits in
**both** pairs so a single busy runner interval cannot fail the check.

| Metric                                          | Relative increase |   Absolute increase |
| ----------------------------------------------- | ----------------: | ------------------: |
| Matching hint P90, two-frame paint estimate P90 |               35% |              100 ms |
| Animation frame interval P90                    |               30% |                6 ms |
| Intervals above 50 ms per minute                |              100% |              20/min |
| Renderer CPU as a share of one logical core     |               50% | 8 percentage points |

P90 uses the nearest rank among observed times in each run. A matching
hint identifies the played string regardless of tuning accuracy. CPU
uses the change in Chromium renderer process counters across all threads,
including workers, divided by wall time from page load to report. This
includes warmup and excludes other processes. It cannot establish phone
battery use. The comparison rejects hidden or incomplete profiles, changed
sample rates or renderers, and runs delivering fewer than 80% of the
expected 4096-sample hops during playback. The PR build must also return
at least 80% of expected Worker replies in Chromium. Baselines can predate
the Worker.

Actions publishes the table and retains `coverage/performance/` for
14 days, including revision IDs, Chromium version, individual reports and
partial diagnostics on failure. Keep the separate audio quality gate to
detect pitch regressions.

### Recorded audio comparison (pull requests)

Run `npm run test:audio-quality -- origin/master` locally, or pass another
base revision. CI uses the merge commit's first parent. Both versions use
the same current test code, fixtures and installed dependencies. Only
`src/audio` and `src/core` change. Changes to dependencies, capture hardware
and React scheduling need separate validation. The job writes a summary
and uploads `coverage/audio/` for 14 days with the two JSON reports,
revisions and comparison, including on a failed gate.

- Tracked means at least one published estimate within 50 cents of the
  independent reference per take/condition. Correct windows use every
  8192-sample window with a 4096-sample hop, including attack and gaps.
- Median and P90 use nearest ranks. Accuracy uses absolute cents over
  published estimates including wrong notes. First correct times use audio
  milliseconds from clip start among detected cases. The second table
  pairs the same detected cases across revisions.
- False greens use all frames of fixed signals at ±9, 10, 15 and 25 cents.
  Noise positives count every published pitch on fan, street and crowd alone.
  Processing time measures the analysis pipeline per window on this runner.
- Fail per instrument on a lost take, fewer correct windows (including
  detuned controls), extra wrong notes, octave errors, false greens,
  noise positives, a changed denominator, slower matched median or P90, or
  median/P90 error growth above 0.5 cent. Wall time is informational.
  The existing recording tests also run with absolute thresholds.

The separate **iOS startup** workflow runs on PRs that touch the app, iOS project,
dependencies or relevant configuration. It cold-launches a Release build in the
iOS 27 simulator and checks that the tuner renders. Store release repeats this
check on the release commit before TestFlight signing.

Pushes to `master` that touch `docs/knowledge/**` do **not** auto-sync external
wikis. GitHub/Notion wiki sync is manual (`workflow_dispatch` only). Local
`knowledge:check` still runs on every PR.

The **Version bump** workflow runs on pushes to `master`.

| Job                | What it runs                                                                |
| ------------------ | --------------------------------------------------------------------------- |
| Bump patch version | `npm run version:patch`, commit `Bump version to x.y.z (n).`, push `master` |

The bump job skips its own commit, so it does not loop. GitHub Actions needs permission to push to `master` (branch protection must allow that token). The following store archive is built from that commit, so Settings shows the new version.

When that CI run succeeds, **Store release** uploads the bump commit:

| Job           | What it uploads                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| TestFlight    | `xcodebuild` archive (`xcode-27`, Xcode 27.1 / iOS 27.1 SDK, `TARGETED_DEVICE_FAMILY=1`) and `exportArchive` with `destination: upload` |
| Play internal | `gradlew bundleRelease`, then the Play `internal` track                                                                                 |

The bump commit cannot start the workflow itself (`GITHUB_TOKEN` pushes do not trigger Actions). The workflow waits for CI on the parent commit, then takes the bump child. Re-upload from Actions → Store release (`sha` defaults to `master`). Signing uses repository secrets listed in `docs/knowledge/areas/ci-cd.md`. There is no Fastlane.

**Store ratings** is a separate daily job. It publishes the public App Store snapshot to TelemetryDeck. It does not build or upload an app binary. Run it by hand from Actions → Store ratings.

**Deploy** uses the exact commit of a successful CI push on `master`. It skips
publication when a newer commit has passed CI. PRs changing the deploy workflow,
Pages Playwright config or smoke test run only the build and verification job.

| Job                             | What it runs                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Build and verify Pages artifact | `npm run build` → `npx playwright test --config playwright.pages.config.ts` → upload verified artifact on master |
| Deploy (GitHub Pages)           | Publish to https://anystring.app/                                                                                |
| UI check (live site)            | `npm run test:e2e:live` — Playwright smoke tests on the deployed URL                                             |

## Tuner lifetime

The read-only `tuner-lifetime.yml` workflow compares a PR merge commit with
its first parent when app, fixture, script or build inputs change. Manual runs
also compare the selected revision with its first parent. Run locally with
Node 22 and Playwright Chromium using `npm run test:lifetime -- origin/master`.
The local head includes working-tree changes. Both production bundles use the
same dependencies and Vite settings. Analytics is disabled and only the local
preview server on port 41987 is allowed through the browser request filter.

After warm-up, each build runs 100 Start/Stop cycles. Each cycle switches
Strings → Chromatic → Strings, plays a note, simulates 610 seconds hidden,
requires a new microphone source, then plays another note. At zero and every
20 cycles a further interruption while stopped tests playback cleanup. CDP
collects garbage and inspects heap, backing storage, DOM, listeners and native
wrapper counts. Each query releases its own object group. No app reset is
called to force a clean result.

- Any live track, worker or open capture context at a checkpoint fails. A
  single warm preview context is reported only where the base also retains
  one. After [#106](https://github.com/BadKirill/anystring/pull/106) returns
  the base to zero, a new warm context after interruption fails.
- Compare final minus warm-up growth against positive base growth plus
  measurement allowances. These are 1 MiB of JS heap, 512 KiB of backing
  storage, 100 DOM nodes, 20 listeners, 12 ended tracks, 6 ports, 4 buffers
  and 2 each for contexts, worklets or worker objects. Chromium may retain
  stopped track wrappers from the latest inspection batch. Compare those
  across full batches, allowing at most two ended wrappers per cycle of the
  first batch. If every base checkpoint from cycle 20 onward has zero track
  wrappers, every matching head checkpoint must also have zero. The full
  delta stays visible. Live tracks have zero allowance.
  The original capture processor retains closed graphs. [#107](https://github.com/BadKirill/anystring/pull/107) addresses that
  leak. A green comparison alone cannot establish that the base is leak-free.
- Frame intervals exclude warm-up and diagnostic checkpoints. Report nearest-rank
  P95/P99 and count intervals over 50 ms. Each percentile fails above base plus
  the greater of 17 ms and 25% of base. This allows a single extra refresh
  interval on a shared runner. `run.json` also records gaps above 50 ms by
  callback wall time or frame timestamp, with the cycle and latest scripted
  action. The two intervals can straddle the same stall. Do not add them
  together or infer causality from the action label.
  Headless Chromium with a simulated microphone
  does not measure OS frame pacing, native memory or physical audio routing.
- Each revision runs its complete detector tests, covering at least C0–B6
  at 44.1 and 48 kHz, silence and shifted controls. A second pass compares
  the same four bass recordings with identical tests. Each recording must
  retain its correct windows and reach its first correct reading at least as
  quickly in audio time. The existing octave and false-green assertions remain.

The `tuner-lifetime` artifact includes revision IDs, Chromium version,
per-build JSON evidence, intervals and the comparison. The workflow always
publishes status and uploads available diagnostics, including partial runs and
a screenshot on browser failure. Local results are in `coverage/lifetime/`.
Save them before running the unit coverage command, which clears that directory.

## Android Maestro

The Android build publishes one debug APK for one day. Both Maestro jobs use
that APK on fresh Linux KVM emulators. Each job installs Maestro 2.8.0 from its
release ZIP and checks its SHA-256 digest. The emulators run offline during
the tests. A failure on one image leaves the other job running.

The Google APIs x86_64 matrix pairs API 36.1 with WebView 134 and API 37.0
with WebView 145. The runner checks the actual provider before and after the
suite and fails if its major differs. When refreshing an image, check the
full version in the job log and keep the WebView 134 regression covered.

On a failed run, download the matching `maestro-android-<api>-<attempt>`
artifact within seven days. Start with `report.xml` and the failing step's
screenshot and hierarchy in `flows/`. The root `screen.png`, `hierarchy.xml`
and `logcat.txt` show device state at suite exit, which may be later than the
failure. `webview.txt` records the provider. Setup failures may have only SDK
or emulator logs. The screenshot and logs come from disposable emulators.

To reproduce on a local test emulator, run `npm run test:e2e:native -- android`.
The flows clear app state. To repeat a single flow on the installed APK, use
`ANDROID_SERIAL=emulator-5554 bash scripts/maestro-android.sh .maestro/android-modes.yaml`
with your emulator serial. Results go to `test-results/maestro-android/`
unless `MAESTRO_RESULTS` is set. Set `EXPECTED_WEBVIEW_MAJOR` to require a
specific major locally.

## UI check after deploy

The **UI check (live site)** job is the automated equivalent of a Cursor browser MCP review:

- Opens the real deployed app in headless Chromium (mobile viewport)
- Verifies the page loads, controls are visible, tuning picker works, string gauges render
- Runs automatically after every successful deploy — no manual step

Locally you can run the same check:

```bash
PLAYWRIGHT_BASE_URL=https://anystring.app npm run test:e2e:live
```

For interactive visual review in Cursor, use the **cursor-ide-browser** MCP (`browser_navigate`, `browser_snapshot`, `browser_take_screenshot`) against the live URL or `npm run dev`.

## Branch protection (recommended)

In GitHub → Settings → Branches → Add rule for `master`:

- Require the ten shared checks and both PR comparisons before merge
- Optional: require Deploy UI check to pass (only runs after merge to master)
