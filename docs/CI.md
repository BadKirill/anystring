# CI/CD pipeline

Every push and pull request runs the **CI** workflow with ten jobs.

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
  first batch. The full delta stays visible. Live tracks have zero allowance.
  The original capture processor retains closed graphs. [#107](https://github.com/BadKirill/anystring/pull/107) addresses that
  leak. A green comparison alone cannot establish that the base is leak-free.
- Frame intervals exclude warm-up and diagnostic checkpoints. Report nearest-rank
  P95/P99 and count intervals over 50 ms. Each percentile fails above base plus
  the greater of 17 ms and 25% of base. This allows a single extra refresh
  interval on a shared runner. Headless Chromium with a simulated microphone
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

- Require status checks: all ten CI jobs before merge
- Optional: require Deploy UI check to pass (only runs after merge to master)
