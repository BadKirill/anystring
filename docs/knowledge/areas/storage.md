# Storage

Tags: `storage`, `localStorage`, `persist`, `migrate`  
Path: `src/storage/`

## Role

Persist custom tunings and last active tuning. Dual-write localStorage +
sessionStorage with legacy key absorption.

## Keys (v2)

| Key                                                                        | Purpose                                        |
| -------------------------------------------------------------------------- | ---------------------------------------------- |
| `anystring.v2.customTunings`                                               | `{ v: 2, tunings: Tuning[], activeId: string   | null }` |
| `anystring.v2.activeTuning`                                                | Backup of the selected preset or custom tuning |
| `anystring.v2.customTunings.session` / `anystring.v2.activeTuning.session` | Same in sessionStorage                         |
| `anystring.v2.analyticsEnabled`                                            | `'0'` opted out; missing = on                  |
| `anystring.v2.analyticsClientId`                                           | Random install id                              |
| `anystring.v2.reviewState`                                                 | Successful-session / prompt                    |
| `anystring.v2.privacyAccepted`                                             | Accepted policy date                           |
| `anystring.v2.preferences`                                                 | Locale, theme, vibration, note sound           |

Legacy absorbed (pre-rename and pre-v2): `anytune.v2.customTunings`,
`anytune.v2.activeTuning`, `anytune.customTunings`, `anytune.lastActiveTuning`
(+ `.session` variants). Reads are side-effect free. On mount, `migrateLegacyTunings` copies a recovered selection or list to v2 when the durable file is missing.

## Preferences

`src/core/preferences.ts` normalizes an unknown value into
`{ locale: 'en' | 'ru', theme: 'dark' | 'light', hapticOnTune, noteSound, concertPitchHz }`.
`concertPitchHz` accepts whole numbers from 400 to 480 and defaults to 440.
Missing, corrupt, or unknown fields fall back to English, dark, vibration on,
and note sound on — the behavior from before the settings sheet.
`preferencesStore.ts` reads and writes `anystring.v2.preferences` and keeps one
snapshot for `useSyncExternalStore`. While subscribed, rendering and haptics
read the snapshot from memory. Subscription, storage changes in other windows
(including a full clear), page restoration and return to the foreground refresh
it from storage. A successful same-window write updates subscribers directly.
A blocked write leaves the snapshot unchanged. Consent has a separate store.

## Selection and storage

- `customTuningsStore.ts` exposes the selection, save, rename and delete actions.
  Selecting a preset persists its id without adding it to My tunings. Saving a
  draft creates a custom id and selects it. Renaming an inactive entry leaves
  the selection alone. Deleting the current entry clears it.
- `tuningData.ts` validates notes, instruments and integer octaves 0–8. It drops
  invalid strings and rejects a tuning with no strings left. It deduplicates
  custom tunings by instrument, name and ordered pitches. A modified legacy
  preset gets a stable custom id. Drafts stay in memory.
- `tuningSnapshot.ts` reads and writes storage keys. A valid local file, even
  an empty one, wins over the session copy. If neither exists, recover from
  legacy lists and the separate active keys. A blocked write to one store
  does not prevent writing the other.
- Resolve `activeId` against the preset catalog or the same file's custom
  list. An old v2 file without `activeId` uses the separate active key for
  the id only. A null, unknown or deleted id falls back to Standard E on
  launch. A stale tab cannot restore a deleted custom tuning.

## Patterns

- Validate before use (`normalizeTuning`); `instrument` via `isInstrument`.
- Tests: in-memory `Storage` fake in `customTuningsStore.test.ts`.

## Open when

Persistence bugs, migration, picker missing rows, id collisions, key version bumps.
Bump schema `v` carefully and document here + CATALOG.

## See also

- [core-tunings.md](core-tunings.md) — draft / My tunings predicates
- [state.md](state.md) — save/delete/rename wiring
- [components.md](components.md) — PresetPicker / CustomTuningList
