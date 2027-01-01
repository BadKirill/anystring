# CI/CD pipeline

Every push and pull request runs eight shared **CI** checks. Pull requests also run the recorded audio comparison.

| Job                          | What it runs                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| Lint (ESLint)                | `npm run lint`                                                                              |
| Format (Prettier)            | `npm run format:check`                                                                      |
| Typecheck (TypeScript)       | `npm run typecheck`                                                                         |
| Unit tests (Vitest)          | `npm run test` (95% coverage)                                                               |
| Knowledge graph              | `npm run knowledge:check`                                                                   |
| E2E (Playwright local)       | `npm run test:e2e` against dev server                                                       |
| Android build and unit tests | Native web build, Capacitor sync, Gradle `testDebugUnitTest assembleDebug`                  |
| Production WebKit smoke      | `npx playwright test --config playwright.webkit.config.ts` against a fresh production build |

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

- Require status checks: all eight CI jobs before merge
- Optional: require Deploy UI check to pass (only runs after merge to master)
