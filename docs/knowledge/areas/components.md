# Components / UI

Tags: `ui`, `gauge`, `picker`, `sheet`, `strings`, `chromatic`, `splash`  
Paths: `src/components/`, `src/App.tsx`, `src/App.css`, `src/index.css`, `index.html`

## Composition

`App.tsx` owns modal union (`none` | `presets` | `edit`) and screen tabs
(`strings` | `chromatic`).

**Strings:** Header (title + tuning name + Settings) → ScreenTabs → ModeControls
(Auto + Guided while listening + Listen) → TunerGauge → TuneDirectionHint or
GuidedHint → StringList → InstallHint → modals. The guided status announces
the pass, position, target pitch and next action. Input advice can replace the idle instruction while keeping that target visible. Cancel and Done occupy the
Guided button slot. A string tap goes straight to manual selection.

**Chromatic:** Header (title + Chromatic label + Settings) → ScreenTabs → Listen only →
TunerGauge (♭/# marks, live cents, no latch-to-center) → hint with cents /
flat·sharp. No StringList, Auto, or tuning picker.

Both screens show **Cancel** while microphone access or worklet setup is
pending, **Stop** once capture is live, and **Start tuning** after cancellation,
a stop or an error.

**iPhone Duo layout** (`tunerLayout`): a phone, the outer display, or a Split
View half stays one column (`stack`). The open inner display in portrait widens
that column (`grow`). A crease, or a regular window wider than it is tall,
puts the gauge and the string list on opposite sides (`split`). Chromatic mode
has no list, so a crease shifts that single pane off the hinge (`avoid`).
Sheets stay inside the pane that owns them.

Keep `.layout-primary` as a flex column with its own box. On Android WebView
134, `display: contents` made the microphone button and string row disappear
from Android accessibility on return from Chromatic, even though both still
rendered. The column grows to keep the strings at the bottom on tall screens.

## Launch cover

`index.html` ships the cover markup plus inlined styles so it paints on the
first frame; `main.tsx` fades `#splash` out after React's first paint. The mark
is sized to `30vh` because `ios/App/App/Base.lproj/LaunchScreen.storyboard`
renders the same art at 30% of screen height, so the native launch image hands
over without a jump — and without the black gap that used to sit between them.

## Components

| File                                           | Role                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `TunerGauge.tsx`                               | SVG needle ±50¢, green in-tune                                                                   |
| `StringList.tsx`                               | One-row string buttons + thickness gauge; overflow swipes; in-tune checks                        |
| `stringRailOverflow.ts`                        | Overflow metrics for the string rail                                                             |
| `reviveOverflowScroll.ts`                      | Re-enable WebView overflow after Android recents/resume                                          |
| `TuneDirectionHint.tsx`                        | Direction, idle, clipping status and actionable mic errors in both modes                         |
| `GuidedHint.tsx`                               | Localized guidance, mute prompts, correction and completion                                      |
| `PresetPicker.tsx`                             | Instrument cards + nested presets + My tunings + save draft                                      |
| `CustomTuningList.tsx` / `CustomTuningRow.tsx` | Saved customs: rename/delete/swipe                                                               |
| `NotePicker.tsx`                               | Note + octave chips (`MIN_OCTAVE`–`MAX_OCTAVE`) in Sheet; plays that instrument’s reference tone |
| `Sheet.tsx`                                    | Bottom sheet modal shell                                                                         |
| `SwipeableRow.tsx` + `useSwipeOffset.ts`       | Reveal edit/delete actions                                                                       |
| `TextField.tsx`                                | Named input for save/rename                                                                      |
| `InstallHint.tsx`                              | iOS add-to-home; dismissed via localStorage, hidden on native                                    |
| `ConcertPitchControl.tsx`                      | A4 selector, shortcuts and save error                                                            |
| `AboutSheet.tsx`                               | Settings: language, theme, vibration, note sound, analytics; About folds away                    |
| `useUi.ts`                                     | Current locale’s copy                                                                            |
| `ReviewPrompt.tsx`                             | Web store-rating banner                                                                          |
| `PrivacyNotice.tsx`                            | Policy-update banner until the current version is accepted                                       |
| `useLockBodyScroll.ts`                         | Lock scroll when sheet open                                                                      |
| `strings.ts`                                   | User-facing copy (`UI` is English; `copyFor` adds Russian)                                       |

## Patterns

- Touch-first chips/buttons. Dark is the default; `data-theme="light"` on `<html>` swaps the same tokens.
- The header control is a gear. Settings holds language (Eng/Ru), theme, the in-tune vibration, note sound in Choose note, and the analytics opt-out. Those three booleans are switches beside a title and a muted subtitle; language and theme stay chips. About (tagline and privacy) is a disclosure. Version and links stay visible.
- Copy comes from `useUi()` / `copyFor`. Do not hardcode user-facing strings outside `strings.ts`. Preset names stay the stored English names.
- Presentational components; side effects live in state/audio/storage.
- Screen tabs reuse `.chip` / `.chip-selected`.
- Preset picker: each instrument is a card. Tapping it expands **that** card’s
  background around its presets (`height: 0` → `auto`), so tunings sit
  visually inside the instrument as raised chips, not in a shared list below. One instrument
  expanded (`activeTuning.instrument` after first paint); tapping another header
  leaves the first open. Tapping an open header collapses only that card.
  My tunings stays expanded. Sheet children do not flex-shrink, so
  empty-state copy cannot sit under headers.
- When a detected string is outside the visible row, `StringList` scrolls the
  row horizontally. The page stays in place so the privacy notice and header
  stay readable on short screens.
- During live tuning, the string row can skip renders while only the needle
  moves. Its target, checked strings, manual choice, tuning and locale remain
  live. Scroll updates publish changes to the range or reachable edges.
  Scale marks are static.
- The gauge skips same-side changes under 0.25 cents from the last rendered
  position. This is less than a CSS pixel of travel at the widest layout.
  Sign, center, color and scale endpoints remain exact. A different target
  label, mode or missing reading resets the needle without a sweep. Other
  moves use an 80 ms linear transition unless reduced motion is enabled.
  Paint the needle after the hub and marks so the browser can composite
  the moving line alone. A needle that starts centered shares the dial's layer.
  Request a transform layer at the first nonzero angle and keep the hint
  through center for that target. A new target or mode starts fresh. Drop
  the hint on signal loss, Stop or a preference for reduced motion.
  Pitch analysis, the ±8 cent tolerance and text hints remain independent.
- Only a scrolling row needs bounds checks to reveal the active string.
  Recheck the current target when the row starts overflowing, even when the
  pitch has stayed on that string.
- After the app returns from the background, `reviveOverflowScroll`
  toggles overflow so Chromium/WebView swipe scrolling starts again.
- In Auto, identical pitches prompt the user to tap the string they played.
  The hint lists the matching button numbers, starting at 1. Tapping one
  targets only that string. Auto restores the prompt for the next unison.
- A checked string keeps its note label and its active or manual highlight.
  Reserve the checkmark and gap inside the original button height so the first
  lock cannot push other strings up or move the controls below the row.
  The button name gains `, in tune` (`UI.inTune`) and a green check. Chromatic
  renders no string list.

## Open when

Layout, gauge feel, screen tabs, picker lists, swipe UX, install hint, copy,
launch cover.

## See also

- [state.md](state.md) · [core-tunings.md](core-tunings.md) · UI copy in `src/components/strings.ts`
