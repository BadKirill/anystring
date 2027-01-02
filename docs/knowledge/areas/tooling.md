# Tooling

Tags: `vite`, `pwa`, `typescript`, `npm`

## Scripts (`package.json`)

| Script                       | Purpose                                                                    |
| ---------------------------- | -------------------------------------------------------------------------- |
| `dev`                        | Vite dev server                                                            |
| `build`                      | `tsc -b` + Vite production build                                           |
| `build:native`               | Same build with `CAP_BUILD=1`: relative base, no service worker            |
| `cap:sync`                   | Stamp iOS version, `build:native`, then `cap sync`                         |
| `cap:ios` / `cap:android`    | Sync, then open Xcode / Android Studio                                     |
| `stamp:native-version`       | Write iOS marketing/build numbers from `package.json`                      |
| `version:*`                  | Bump `package.json` (`patch`/`minor`/`major`/`build`) and stamp iOS        |
| `cap:build:ios-sim`          | Sync + Xcode Debug build for iOS Simulator                                 |
| `cap:build:android-debug`    | Sync + `gradlew assembleDebug` (JDK 21 / Studio JBR)                       |
| `check`                      | lint + format:check + typecheck + unit tests (coverage) + knowledge:check  |
| `test`                       | Vitest run + v8 coverage (95%) and edge-case coverage (≥ 80%)              |
| `test:performance`           | Compare two app revisions in Chromium using the offline audio probe        |
| `test:lifetime`              | Base/head comparison of Chromium resource usage, frames and audio quality  |
| `test:watch`                 | Vitest watch (no coverage gate)                                            |
| `test:e2e` / `test:e2e:live` | Playwright (store shots excluded via `testIgnore`)                         |
| `test:e2e:native`            | Maestro on sim/emulator (`scripts/native-e2e.sh`)                          |
| `screenshots:store`          | Playwright store PNGs with marketing frames (`playwright.store.config.ts`) |
| `knowledge:refresh`          | Regenerate auto file inventory in `file-index.md`                          |
| `knowledge:check`            | Validate local knowledge graph / index / file coverage                     |
| `knowledge:wiki`             | Explicit: mirror → GitHub Wiki (+ read-back)                               |
| `knowledge:notion`           | Explicit: mirror → Notion Wiki (`NOTION_API_KEY`, + read-back)             |

## Config files

| File                                                         | Notes                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `vite.config.ts`                                             | Vite, PWA, Vitest (jsdom + 95% coverage thresholds)                             |
| `capacitor.config.ts`                                        | `com.badkirill.anystring`, app name, `webDir: 'dist'`                           |
| `tsconfig.json` / `tsconfig.app.json` / `tsconfig.node.json` | Project references; strict app                                                  |
| `eslint.config.js`                                           | strictTypeChecked + sonarjs + core portability                                  |
| `.prettierrc` / `.prettierignore`                            | Format ownership                                                                |
| `playwright.config.ts`                                       | E2E; live URL override via env; ignores `e2e/store/**`                          |
| `playwright.store.config.ts`                                 | Store screenshot viewports (iOS 6.7", Duo outer/inner/landscape, Android phone) |
| `.maestro/`                                                  | Native UI flows (permissions, reference tap, backup shots)                      |
| `index.html`                                                 | Marketing landing (web)                                                         |
| `app/index.html`                                             | Tuner SPA shell (web `/app/` + native)                                          |
| `public/CNAME`                                               | Custom domain `anystring.app` for GitHub Pages                                  |
| `public/privacy.html` / `public/support.html`                | Store-required static pages                                                     |
| `store/screenshots/`                                         | App Store / Play listing PNGs                                                   |
| `store/play-listing/COPY.md`                                 | Google Play listing name/descriptions                                           |
| `scripts/generate-icons.mjs`                                 | PWA icons plus iOS/Android app icons and splash screens                         |
| `scripts/appReleaseVersion.ts` / `.test.ts`                  | Parse/bump/stamp version; pick the store-release commit                         |
| `scripts/resolveReleaseCommit.ts`                            | Print the bump commit to upload, or nothing                                     |
| `scripts/stampNativeVersion.ts`                              | Write iOS versions from `package.json`                                          |
| `scripts/bumpAppVersion.ts`                                  | CLI for `npm run version:*`                                                     |
| `scripts/storeRatings.ts` / `printStoreRatings.ts`           | `npm run store:ratings` — App Store counts, exact single stars, written reviews |
| `scripts/storeTelemetry.ts` / `publishStoreRatings.ts`       | `npm run store:ratings:publish` — same snapshot as TelemetryDeck signals        |
| `scripts/native-e2e.sh`                                      | Capacitor debug build/install + Maestro                                         |
| `scripts/refresh-file-index.mjs`                             | Auto file inventory                                                             |
| `scripts/check-knowledge.mjs`                                | Knowledge integrity                                                             |
| `scripts/sync-knowledge-wiki.mjs`                            | GitHub Wiki mirror (explicit)                                                   |
| `scripts/sync-notion-wiki.mjs`                               | Notion Wiki mirror (explicit)                                                   |

## PWA

`vite-plugin-pwa`: standalone, portrait, dark theme `#0d1412`, autoUpdate SW,
offline precache. Icons under `public/`.

## Open when

Changing build base path, PWA manifest, TS/ESLint tooling, or npm scripts.

## See also

- [ci-cd.md](ci-cd.md) · [patterns-and-rules.md](patterns-and-rules.md) ·
  [native-shell.md](native-shell.md)
