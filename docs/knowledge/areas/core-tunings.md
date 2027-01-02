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
| `guided.ts`     | `startGuide`, `stepGuide` — fixed targets, separate tuning and verification passes                                                            |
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

- Auto starts on the nearest target by log-frequency distance. A previous
  target survives midpoint jitter up to 10% of the target interval, capped
  at 15 cents beyond the midpoint. A nearest unison still wins immediately.
- If several strings share the nearest pitch (note and octave), `analyze`
  returns `stringIndex: null`, all zero-based `candidates`, the pitch, cents
  and direction. For Open C on ukulele, G4 matches indices 0 and 3. Manual
  selection still uses `analyzeString` for exactly one index.
- Reentrant ukulele High G: G4 matches string 0, not A4.
- Violin D modal has D3, D4, and D5; each matches its own string.
- Every preset string stays inside a narrower 25–1000 Hz band than the full C0–B8 picker (violin E5 through double-bass B0 / C1).
- Manual: fixed string index via `analyzeString`.
- Chromatic: nearest 12-TET note via `nearestPitch` → `ChromaticAnalysis` (no tuning).
- Direction: `tighten` (flat) / `loosen` (sharp) / `in-tune` (|¢| ≤ 8).
- `stepStringLock` marks only the analyzed string index for the current
  sitting. The key is the tuning id plus each string's MIDI, so a draft edit
  clears the checks. Holding in tune does not pulse again. Chromatic and a
  null index do not pulse.

## Guided tuning

`stepGuide` uses the published frequency before any display hold or pass.
Two consecutive reading IDs must both place the intended index within ±8 cents.
The reading already on screen at start is ineligible. Lost frames and blanks
break the pair. Each new target ignores the previous pitch within half a
semitone while it rings. Matching pitches require a blank first, including
across the pass boundary. A blank means the detector lost pitch. It cannot
prove a string was muted or distinguish physical strings at the same pitch.

Verification starts back at string 1 with empty checks. An out-of-tune reading
requests correction at that index. Only the final verified string completes
the run. These sequential observations cannot guarantee every string still
holds its pitch at the end.

## Custom / draft rules

- Edits flip id to `custom-draft` until saved (state layer).
- `belongsInMyTunings` / `appearsInPicker` gate what shows in PresetPicker lists.

## Open when

New presets, in-tune threshold, string matching, chromatic nearest-note policy,
draft/My tunings membership. Storage and state depend on these predicates — keep
them in sync.

## See also

- [core-music.md](core-music.md) · [storage.md](storage.md) · [state.md](state.md) · [components.md](components.md)

## Manual string warning

A confirmed pitch within 35 cents of another open target or a different octave of the selected pitch hides manual direction and neutralizes the needle until confirmed. This leaves a 30-cent gap between semitone bands and preserves the ±8-cent tuning criterion.
`stringWarning.ts` compares intervals. `StringGuard.tsx` resets confirmation on target, mismatch or signal change. Consent-gated `tuner.guard` sends shown and continue once per warning, with reason and instrument only. Compare continues with shown by reason. Neither action proves a tuning error.

## Capo

In the tuning picker guitar and ukulele can shift sounding targets by 0–12 semitones, limited by the highest supported note. Selection stays local to the current run. Changing instrument or exceeding the range resets it.
`capo.ts` keeps the open preset or draft for editing and storage. `CapoControl.tsx` changes sounding buttons, previews, analysis and checkmarks together. Each new sounding tuning restarts the v2 scope. Compare completion for capo=on against ordinary string attempts. The optional tuner.capo action counts enable, move and disable transitions without frets or user labels.
A fallback to another instrument after deleting or refreshing a saved tuning
also clears the capo. The disable event names the instrument that had it.

## Intonation check

Use calibrated open strings for the fret 12 check. With a capo set, ask the player to remove it and retain its position for the tuner.

The tuning picker offers a repeatable fret 12 check for guitar, bass and ukulele with separate, local results for each string.

Each measurement uses three distinct pitch readings within 4 cents and no gap over 250 ms. Tune the open string within 8 cents, mute, play the harmonic near twice the measured open frequency (25 cents), mute and play the fretted note (75 cents). The latter two bounds reject unrelated notes. The median frequency at each step limits attack jitter. The displayed difference is 1200 log2(fretted / harmonic). Two readings must agree within 5 cents and fall in the same category (flat, within 8 cents or sharp). A dropout can resemble muting, so repeat checks matter. Pressure and string condition affect the result.

Check readings are isolated from string locks, review eligibility and v2 attempts. The consent-gated `intonation.check` event records instrument, step and categorical result. Compare confirmed results to all result events, including repeats. This measures checks per result, not unique instruments or repairs.
