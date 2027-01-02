# CI/CD

Tags: `ci`, `deploy`, `pages`, `github-actions`  
Docs: `docs/CI.md` · Workflows: `.github/workflows/`

## CI (`ci.yml`) — every push/PR

Separate GitHub checks:

1. Lint — `npm run lint`
2. Format — `npm run format:check`
3. Typecheck — `npm run typecheck`
4. Unit tests — `npm run test` (Vitest + 95% coverage + edge-case coverage ≥ 80%)
5. Knowledge graph — `npm run knowledge:check` (local snapshot only)
6. E2E local — `npm run test:e2e`
7. Android build and unit tests — native bundle, Capacitor sync, Gradle `testDebugUnitTest assembleDebug`
8. Production WebKit smoke — `npx playwright test --config playwright.webkit.config.ts`
9. Maestro Android — two jobs install the same debug APK and run the four
   Android flows on different WebView versions. See [artifacts and reproduction](../../CI.md#android-maestro).

Pull requests also compare recorded pitch quality with `npm run test:audio-quality`
and Chromium playback with `npm run test:performance`. Both jobs use the
merge commit's first parent and retain summaries and diagnostic reports.
See [CI](../../CI.md) for regression thresholds and denominators.

The separate `ios-startup.yml` workflow verifies a Release cold start on the iOS 27 simulator for app and iOS changes. Store release runs it on the selected commit before signing for TestFlight. Android release runs independently.

External Wiki sync is **not** run on push/PR. Manual
`workflow_dispatch` only (`.github/workflows/knowledge-wiki.yml`).

## Tuner lifetime (`tuner-lifetime.yml`)

PR input changes and manual runs compare the selected build to its first
parent. See [budgets and limitations](../../CI.md#tuner-lifetime). The
read-only workflow preserves diagnostics even when a comparison fails.

## Version bump (`version-bump.yml`) — push to `master`

Runs `npm run version:patch` (marketing patch + `buildNumber`) and pushes
`Bump version to x.y.z (n).` back to `master`. That commit does not bump again.
Store builds taken from `master` after this job show the new version in Settings.
The workflow token must be allowed to push to `master`.

## Store release (`store-release.yml`) — after CI succeeds on `master`

The bump commit is pushed with `GITHUB_TOKEN`, so it does not start workflows
itself. This workflow runs on `workflow_run` when **CI** completes successfully
on `master`. It polls (up to 5 minutes) for the first-parent child of the CI
commit and uploads **only when that child is a version bump**. If the next
commit on `master` is not that bump, the upload is skipped. A manual
`workflow_dispatch` re-uploads a bump commit (`sha` defaults to `master`).

| Job           | What it uploads                                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TestFlight    | `xcodebuild` archive on `xcode-27` with `TARGETED_DEVICE_FAMILY=1`, requiring `Xcode_27.1.app` (iOS 27.1 SDK), then `exportArchive` with `destination: upload` |
| Play internal | `gradlew bundleRelease`, then Play track `internal` (`status: completed`)                                                                                      |

No Fastlane. Signing material is repository secrets, written into the runner
and deleted at the end. Android reuses `android/keystore.properties` (gitignored).
iOS signing is manual via `ios/App/ExportOptions.plist` (`teamID` and the
profile name are filled on the runner).

| Secret                            | Use                                                      |
| --------------------------------- | -------------------------------------------------------- |
| `APPLE_TEAM_ID`                   | Apple Developer team                                     |
| `IOS_DIST_CERT_P12_BASE64`        | Apple Distribution certificate (`.p12`, base64)          |
| `IOS_DIST_CERT_PASSWORD`          | Password for that `.p12`                                 |
| `IOS_PROVISIONING_PROFILE_BASE64` | App Store profile for `com.badkirill.anystring`          |
| `ASC_KEY_ID` / `ASC_ISSUER_ID`    | App Store Connect API key                                |
| `ASC_PRIVATE_KEY`                 | API key `.p8` contents (App Manager)                     |
| `ANDROID_KEYSTORE_BASE64`         | Upload keystore (`android/upload-keystore.jks`)          |
| `ANDROID_KEYSTORE_PASSWORD`       | Keystore password                                        |
| `ANDROID_KEY_ALIAS`               | Key alias                                                |
| `ANDROID_KEY_PASSWORD`            | Key password                                             |
| `PLAY_SERVICE_ACCOUNT_JSON`       | Play Console service account (release to testing tracks) |
| `TELEMETRYDECK_APP_ID`            | Baked into web and native JS at build time               |

One-time in the consoles: a TestFlight internal group, and the Play service
account invited with release-to-testing permission. The first AAB was uploaded
by hand, so the Play Developer API accepts later uploads.

## Store ratings (`store-ratings.yml`) — daily on `master`

`npm run store:ratings:publish` with `TELEMETRYDECK_APP_ID`. Sends the public
App Store snapshot. `workflow_dispatch` runs the same job. It does not build
or upload a store binary.

## Deploy (`deploy.yml`)

1. Successful CI on a `master` push starts a build of the tested commit.
2. Run WebKit smoke against that artifact with `playwright.pages.config.ts`.
   PRs touching this config, the deploy workflow or smoke test stop here.
3. Publish to https://anystring.app/ only if no newer commit has passed CI.
4. Run `npm run test:e2e:live` after publication.

## Agent notes

- Do not merge with failing CI checks.
- After structural changes: update **local** `docs/knowledge/` + `knowledge:check`.
- Notion / GitHub Wiki: only on explicit user request, then read-back.
- No commit/PR automation for external wikis.

## Open when

Changing workflows, Node version, Pages base path, or check matrix.

## See also

- [testing.md](testing.md) · [tooling.md](tooling.md) · [native-shell.md](native-shell.md)
