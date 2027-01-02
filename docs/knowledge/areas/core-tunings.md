# Core: tunings

Tags: `tuning`, `preset`, `analyzer`, `custom`, `draft`, `chromatic`  
Path: `src/core/tunings/`

## Role

Tuning model, built-in presets, nearest-string / chromatic analysis, custom/draft
predicates.

## Types (`types.ts`)

- `Instrument = 'guitar' | 'bass' | 'ukulele' | 'violin' | 'viola' | 'cello' | 'double-bass'`
- `INSTRUMENTS` — picker order; `isInstrument` for storage validation
- `InstrumentString = { pitch: Pitch }`
- `Tuning = { id, name, instrument, strings }`

## Modules

| File            | Key API                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `presets.ts`    | `PRESET_TUNINGS`, `presetsFor`, `toggleExpandedInstruments`, `DEFAULT_TUNING_ID` (`guitar-standard`). Picker order is `INSTRUMENTS`.          |
| `analyzer.ts`   | `IN_TUNE_CENTS = 8`, `analyze`, `analyzeString`, `analyzeChromatic`, `TuneDirection`, `StringAnalysis`, `UnisonAnalysis`, `ChromaticAnalysis` |
| `custom.ts`     | `DRAFT_TUNING_ID`, `isSavedCustomTuning`, `isDraftTuning`, `isUnmodifiedPreset`, `belongsInMyTunings`, `appearsInPicker`                      |
| `stringLock.ts` | `tuningLockKey`, `stepStringLock` — session checks and the in-tune haptic edge                                                                |
| `index.ts`      | barrel                                                                                                                                        |

Built-in presets, low string to high:

- Guitar — 6/7/8-string, Drop D, half-step down, Drop C#, Drop C
- Bass — 4-string, Drop D, 5-string
- Ukulele — High G, Low G, D tuning, Baritone, Open C
- Violin — standard GDAE, Cross A, Sawmill, D modal, High bass, G modal, Calico
- Viola — standard CGDA, five-string, violin pitch, Cross D-A
- Cello — standard CGDA, five-string, Bach Suite V (CGDG), Kodaly
- Double bass — orchestral EADG, solo, five-string low B, low C, fifths, Drop D

## Analyzer behavior

- Auto: nearest target string on log-frequency scale → cents + direction.
- If several strings share the nearest pitch (note and octave), `analyze`
  returns `stringIndex: null`, all zero-based `candidates`, the pitch, cents
  and direction. For Open C on ukulele, G4 matches indices 0 and 3. Manual
  selection still uses `analyzeString` for exactly one index.
- Reentrant ukulele High G: G4 matches string 0, not A4.
- Violin D modal has D3, D4, and D5; each matches its own string.
- Every preset string stays inside a narrower 25–1000 Hz band than the full C0–B6 picker (violin E5 through double-bass B0 / C1).
- Manual: fixed string index via `analyzeString`.
- Chromatic: nearest 12-TET note via `nearestPitch` → `ChromaticAnalysis` (no tuning).
- Direction: `tighten` (flat) / `loosen` (sharp) / `in-tune` (|¢| ≤ 8).
- `stepStringLock` marks only the analyzed string index for the current
  sitting. The key is the tuning id plus each string's MIDI, so a draft edit
  clears the checks. Holding in tune does not pulse again. Chromatic and a
  null index do not pulse.

## Custom / draft rules

- Edits flip id to `custom-draft` until saved (state layer).
- `belongsInMyTunings` / `appearsInPicker` gate what shows in PresetPicker lists.

## Open when

New presets, in-tune threshold, string matching, chromatic nearest-note policy,
draft/My tunings membership. Storage and state depend on these predicates — keep
them in sync.

## See also

- [core-music.md](core-music.md) · [storage.md](storage.md) · [state.md](state.md) · [components.md](components.md)

## Intonation check

The tuning picker offers a repeatable fret 12 check for guitar, bass and ukulele with separate, local results for each string.

Each measurement uses three distinct pitch readings within 4 cents and no gap over 250 ms. Tune the open string within 8 cents, mute, play the harmonic near twice the measured open frequency (25 cents), mute and play the fretted note (75 cents). The latter two bounds reject unrelated notes. The median frequency at each step limits attack jitter. The displayed difference is 1200 log2(fretted / harmonic). Two readings must agree within 5 cents and fall in the same category (flat, within 8 cents or sharp). A dropout can resemble muting, so repeat checks matter. Pressure and string condition affect the result.

Check readings are isolated from string locks, review eligibility and v2 attempts. The consent-gated `intonation.check` event records instrument, step and categorical result. Compare confirmed results to all result events, including repeats. This measures checks per result, not unique instruments or repairs.
