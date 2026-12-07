# Storage

Tags: `storage`, `localStorage`, `persist`, `migrate`  
Path: `src/storage/`

## Role

Persist custom tunings and last active tuning. Dual-write localStorage +
sessionStorage with legacy key absorption.

## Keys (v2)

| Key                                                                        | Purpose                              |
| -------------------------------------------------------------------------- | ------------------------------------ |
| `anystring.v2.customTunings`                                               | `{ v: 2, tunings: Tuning[] }`        |
| `anystring.v2.activeTuning`                                                | Active `Tuning` JSON                 |
| `anystring.v2.customTunings.session` / `anystring.v2.activeTuning.session` | Same in sessionStorage               |
| `anystring.v2.analyticsEnabled`                                            | `'0'` opted out; missing = on        |
| `anystring.v2.analyticsClientId`                                           | Random install id                    |
| `anystring.v2.reviewState`                                                 | Successful-session / prompt          |
| `anystring.v2.privacyAccepted`                                             | Accepted policy date                 |
| `anystring.v2.preferences`                                                 | Locale, theme, vibration, note sound |

Legacy absorbed (pre-rename and pre-v2): `anytune.v2.customTunings`,
`anytune.v2.activeTuning`, `anytune.customTunings`, `anytune.lastActiveTuning`
(+ `.session` variants). Reading any of them rewrites the data under the
`anystring.*` keys.

## Preferences

`src/core/preferences.ts` normalizes an unknown value into
`{ locale: 'en' | 'ru', theme: 'dark' | 'light', hapticOnTune, noteSound }`.
Missing, corrupt, or unknown fields fall back to English, dark, vibration on,
and note sound on — the behavior from before the settings sheet.
`preferencesStore.ts` reads and writes `anystring.v2.preferences` and keeps one
snapshot for `useSyncExternalStore`. A blocked write leaves that snapshot as it
was.

## Public API (`customTuningsStore.ts`)

`normalizeTuning`, `readCustomTunings`, `saveCustomTuning`, `deleteCustomTuning`,
`renameCustomTuning`, `readActiveTuning`, `writeActiveTuning`, `persistTuningToList`,
`mergePickerTunings`, `upsertInList`, `createCustomId`

## Internal flow (read path)

1. `readTuningListSourcesOnly` merges v2 local + session + legacy list keys.
2. `absorbActiveTunings` also pulls active/legacy active into the merge map.
3. Entries pass `normalizeTuning` → `ensureStoredId` → `belongsInMyTunings`.
4. Dedupe key = fingerprint: `instrument|name|note:octave|...`.
5. `readCustomTunings` / list writers call `syncActiveIntoList` so a saved-looking
   active tuning is not orphaned from My tunings.

## Write / id rules

- List file always `{ v: 2, tunings }` via `writeTuningList` (both storages).
- `ensureStoredId`: drafts and unmodified presets keep ids; others get `custom-*`
  if missing.
- `writeRaw` swallows quota/blocked storage errors (mobile until gesture) and
  reports whether the write landed. A successful v2 list write deletes legacy
  list keys, so a deleted tuning cannot come back from `anytune.*`.
- Stored notes must be `NOTE_NAMES`. Octave is an integer from `MIN_OCTAVE` to
  `MAX_OCTAVE` (0–6). Anything else is dropped; a tuning with no remaining
  strings is dropped.
- `createCustomId` stays unique when two saves share one millisecond.
- Membership / picker visibility comes from `core/tunings/custom`, not duplicated here.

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
