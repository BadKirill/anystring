# State

Tags: `state`, `hooks`, `useTunerState`, `chromatic`, `screen`  
Path: `src/state/`

## Role

Compose tuner screen state without Redux/Zustand. Single hook surface for `App`.

## Modules

| File                     | Role                                                                   |
| ------------------------ | ---------------------------------------------------------------------- |
| `appState.ts`            | `useTunerState`, `TunerState`, screen tabs, draft edit, analysis route |
| `useUsageTelemetry.ts`   | Anonymous events + review prompt after in-tune sessions                |
| `useAttemptTelemetry.ts` | Independent v2 attempts, consent, background and context boundaries    |
| `useSavedTunings.ts`     | Custom list, picker merge, save/delete/rename                          |
| `useStableAnalysis.ts`   | Stabilize string analysis; chromatic uses passthrough (live cents)     |
| `useStringLock.ts`       | Session checkmarks and the in-tune haptic edge                         |
| `useGuidedTuning.ts`     | Commit guided progress once per reading in one listening run           |
| `usePreferences.ts`      | Locale, theme, vibration, and note sound                               |
| `useTargetPass.ts`       | Raw-cents downward pass that also checks a string                      |
| `customTuningActions.ts` | Factories: save draft / delete / rename                                |
| `tuningDefaults.ts`      | `defaultTuning()` from presets                                         |

## `TunerState` surface

- Data: `screen` (`strings` \| `chromatic`), `tuning`, `pickerTunings`,
  `tuningsRevision`, `manualStringIndex`, `analysis` (`DisplayAnalysis`),
  `checkedStrings`, `pitch`, `concertPitchHz`
- Actions: `setScreen`, `selectTuning`, `selectString`, `editString`, `saveDraft`,
  `deleteCustom`, `renameCustom`, `refreshMyTunings`

## Analysis routing

```
frequency + screen + tuning + manualStringIndex + concertPitchHz
  → f = atStandardPitch(frequency, concertPitchHz) when available
  → null frequency? null
  → screen chromatic? { kind: 'chromatic', ...analyzeChromatic(f) }
  → manual null? analyze(f, tuning, previousInScope) → kind 'string' or 'unison'
  → else { kind: 'string', ...analyzeString(f, tuning, index) }
  → useStableAnalysis(..., scope=…, mode=`passthrough` on chromatic or unison | `stabilize` on strings)
```

A unison reading keeps the pitch on the gauge without highlighting a
particular string. It clears the pass and hold without a check or pulse.
The reading alone cannot trigger a successful session or review prompt.
Selecting a string resolves the ambiguity for subsequent measurements.

Silence clears the automatic candidate. Pass evidence is keyed by scope and reading.
The same render supplies the pass and string to the lock, so a stale crossing
cannot mark the next string. Scope reset clears stabilizer latch when screen / tuning / mode changes.
Changing A4 resets the latch, checks and guide, and starts a new v2 attempt while listening.
Screen mode is session-only (not persisted).

The optional `guide` has `current`, `start` and `cancel`. While active, the
target, analysis and checked strings come from the guide. Session checks,
held green and downward passes cannot advance it. Manual selection, Auto,
another screen, settings, preset selection, edits, hidden pages and capture
loss discard the run. Cancel or Done returns to the prior targeting mode.

## String lock

`useStringLock` steps `stepStringLock` from the **displayed** analysis, after
`useStableAnalysis`, plus a raw-cents pass from `stepTargetPass`. In tune for
the check is `direction === 'in-tune'` (`|cents| ≤ IN_TUNE_CENTS`, 8) or a
downward pass: the previous reading on that string was inside the window or
at most 20 cents sharp, and this reading is more than 8 but at most 20 cents
flat. The needle still shows the flat cents. Larger drops do not count.

A check means the string reached in tune during this sitting. It stays after
the note leaves. Derive checks in the same render as the reading or tuning
change. Commit the step in the effect so a discarded render cannot pulse
or carry its checks into the next reading. Reusing an unchanged input also
prevents a second lock on the reading that just cleared the tuning.
The haptic fires on the rising edge only: once when the
analyzed string enters in tune, not again while that hold continues, and again
only after that input leaves in tune. The platform pulse runs
once per step, not per render, and only when `hapticOnTune` is on.

The tuning key is `tuning.id` plus the MIDI of every string. A preset change
or a draft edit clears the checks. Nothing is written to `localStorage`.
Chromatic does not add a check or pulse. A null string index — including a
reference tone the pitch gate has blanked — releases the hold and does not
pulse or mark a string. Only `stringIndex` from that analysis is checked.

## Draft lifecycle

1. `editString` → `withEditedString`: if pitch changed, set `id = custom-draft`,
   name `Custom` (keep name if already draft).
2. `saveDraft(name)` (via saved-tunings actions) persists through storage and
   selects the saved tuning.
3. `selectTuning` writes active tuning to storage and clears manual string.

## Patterns

- Hook composition only — no global store.
- Storage + core predicates stay out of components.

## Open when

Screen tabs, mode switching, draft lifecycle, picker contents, analysis wiring.

## See also

- [audio.md](audio.md) — `usePitch`
- [core-tunings.md](core-tunings.md) — analyze / chromatic / draft ids
- [core-signal.md](core-signal.md) — stabilizer
- [storage.md](storage.md) — persistence
- [components.md](components.md) — consumers
