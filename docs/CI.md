# CI/CD pipeline

Every push and pull request runs the **CI** workflow with six separate checks visible in GitHub:

| Job                    | What it runs                          |
| ---------------------- | ------------------------------------- |
| Lint (ESLint)          | `npm run lint`                        |
| Format (Prettier)      | `npm run format:check`                |
| Typecheck (TypeScript) | `npm run typecheck`                   |
| Unit tests (Vitest)    | `npm run test` (95% coverage)         |
| Knowledge graph        | `npm run knowledge:check`             |
| E2E (Playwright local) | `npm run test:e2e` against dev server |

Pushes to `master` that touch `docs/knowledge/**` do **not** auto-sync external
wikis. GitHub/Notion wiki sync is manual (`workflow_dispatch` only). Local
`knowledge:check` still runs on every PR.

Pushes to `master` also run **Version bump**, then the **Deploy** workflow:

| Job                | What it runs                                                                |
| ------------------ | --------------------------------------------------------------------------- |
| Bump patch version | `npm run version:patch`, commit `Bump version to x.y.z (n).`, push `master` |

The bump job skips its own commit, so it does not loop. GitHub Actions needs permission to push to `master` (branch protection must allow that token). The following store archive is built from that commit, so Settings shows the new version.

When that CI run succeeds, **Store release** uploads the bump commit:

| Job           | What it uploads                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| TestFlight    | `xcodebuild` archive (`macos-26`, `Xcode_27.1.app` when installed, `TARGETED_DEVICE_FAMILY=1`) and `exportArchive` with `destination: upload` |
| Play internal | `gradlew bundleRelease`, then the Play `internal` track                                                                                       |

The bump commit cannot start the workflow itself (`GITHUB_TOKEN` pushes do not trigger Actions). The workflow waits for CI on the parent commit, then takes the bump child. Re-upload from Actions → Store release (`sha` defaults to `master`). Signing uses repository secrets listed in `docs/knowledge/areas/ci-cd.md`. There is no Fastlane.

**Store ratings** is a separate daily job. It publishes the public App Store snapshot to TelemetryDeck. It does not build or upload an app binary. Run it by hand from Actions → Store ratings.

Pushes to `master` also run the **Deploy** workflow:

| Job                   | What it runs                                                         |
| --------------------- | -------------------------------------------------------------------- |
| Build (Vite)          | `npm run build` → upload Pages artifact                              |
| Deploy (GitHub Pages) | Publish to https://anystring.app/                                    |
| UI check (live site)  | `npm run test:e2e:live` — Playwright smoke tests on the deployed URL |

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

- Require status checks: all six CI jobs before merge
- Optional: require Deploy UI check to pass (only runs after merge to master)
