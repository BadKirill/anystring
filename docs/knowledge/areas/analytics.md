# Analytics and review prompt

Tags: `analytics`, `telemetry`, `review`, `privacy`, `opt-out`

Paths: `src/core/analytics/`, `src/core/review/`, `src/storage/telemetryStore.ts`,
`src/storage/privacyNotice.ts`, `src/platform/telemetryClient.ts`,
`src/platform/reviewPrompt.ts`, `src/state/useUsageTelemetry.ts`,
`src/components/ReviewPrompt.tsx`, `src/components/PrivacyNotice.tsx`

## Intent

Measure how the tuner is used without audio, names, or ads. Ask for a store
rating after three successful sessions. Settings controls usage statistics.
The rating prompt uses local session counts independently of that switch.
Events stay off until the current privacy
policy (`2026-10-05`) is accepted from the in-app banner. The banner links to
`https://anystring.app/privacy.html` and shows on web, PWA, and the native shell.

## Events (closed union)

`app.open`, `screen.view`, `mic.start`, `mic.error`, `tuning.select`,
`tuning.save`, `session.end`, `review.request`.

Custom tunings travel as `preset: "custom"` or `"draft"`. Session length is a
bucket. Locale is a language subtag. Frequencies and custom names never leave
the device.

Ingest is TelemetryDeck (`POST https://nom.telemetrydeck.com/v2/`) with a
SHA-256 client hash. App id is `__TELEMETRY_APP_ID__` from `TELEMETRYDECK_APP_ID`.
A blank id is a no-op (CI, local without secrets).

Public App Store counts are a separate server snapshot
(`npm run store:ratings:publish`, ingest v3). They are not sent by the app.
`store.ratings` carries the total. `store.reviews` carries the written-review
count and text. `store.country` carries one storefront, labeled with its star
or its average. The time on those signals is the report run. Written reviews
keep the date Apple published inside the text.

## Review

Three in-tune listen sessions → native StoreKit / Play In-App Review, or a web
banner with App Store and Play links. Same version is not asked twice. A new
version waits 90 days.

## Storage keys

| Key                              | Meaning                                |
| -------------------------------- | -------------------------------------- |
| `anystring.v2.analyticsEnabled`  | `'0'` opted out; missing or `'1'` on   |
| `anystring.v2.analyticsClientId` | random install id, hashed before send  |
| `anystring.v2.reviewState`       | `{ successfulSessions, lastRequest }`  |
| `anystring.v2.privacyAccepted`   | accepted policy version (`2026-10-05`) |

## See also

- [storage.md](storage.md) · [state.md](state.md) · [native-shell.md](native-shell.md)
  · [components.md](components.md)
