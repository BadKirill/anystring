# Audio pipeline

Tags: `mic`, `worklet`, `pitchy`, `agc`, `reference-tone`, `noise-floor`, `capture-health`

Path: `src/audio/`

## Hard constraints

- `getUserMedia` audio: **echoCancellation / noiseSuppression / autoGainControl = false**
- Analysis window: **8192** samples (`capture-processor.ts`, pitchy)
- Usable band: **C0–B8**, including the half-semitone to the nearest-note boundary on either end (MIDI [11.5, 119.5)).

The saved A4 calibration sets the C0–B8 boundaries for each window, including
worker replay. RMS and clarity use the physical frequency.

## Session worker

The first window opens a dedicated module worker via Vite. The same
`createMicWindowHandler` processes consecutive 8192-sample windows in order
on either path. Only pitch, clarity and an optional input advice category return to React.
A null publication holds the last display. A blank publication clears it.
Each response also carries a separate local observation for the attempt
observer, including on held jumps. Suppressed windows report no activity.
The worklet sends an independent snapshot. The main thread transfers its buffer
to the worker and retains at most four private copies for ordered recovery.
It clears a copy on acknowledgement and can reuse the storage on the next
dispatch. A buffer still awaiting a reply is never reused.
On construction, transport or load failure, an acknowledgement stall of 500 ms
or overflow, it falls back locally and replays unacknowledged windows in order.
The fallback starts with empty confirmation history, so it may need to reacquire
a sustained note. Stop, restart and reference playback invalidate old replies. Aborting a capture request
also stops its worker when recovery is exhausted.
No samples leave the device.

## Signal and pitch gates

The worklet appends blocks to its ring. After filling it, the processor
checks an 8192-sample window every 4096 samples. It reuses one staging
buffer because the message port copies samples before returning.

At full rate each check posts a snapshot. After two seconds (at least six
checks) of one kind of very quiet input, the worklet posts about two full
snapshots per second instead (one every two hops at 8 kHz). The ring and the checks run at the original
rate. The first changed window travels immediately, including the previous
half-window. Invalid input goes through. A preview restores normal cadence
until after the worker has had time to learn the room again.

Raw RMS at or below 0.00003 bounds centered RMS below the advice threshold
and below the minimum adaptive gate divided by its noise margin. Five such
nonconstant windows already saturate the floor. Constant input resets the
estimator, so changing between these two kinds always restores full rate.
The watchdog still sees fresh windows. Ordinary room noise above this narrow
bound keeps normal cadence. This does not suspend recording.

Each mic session can reuse one private Float32 buffer for DC removal. Only
a separate same-sized buffer is safe. The raw samples must remain available
for the fresh-half test. The high-pass retry reads back the rounded Float32
moving average before overwriting that temporary buffer.

Subtract DC before measuring RMS. A new microphone session starts at
0.0005 RMS (about −66 dBFS). Reject near-Nyquist alternation (lag-one
similarity below −0.8) to avoid folding a high tone into the picker.

Use the five most recent windows without a valid pitch estimate to learn
a local noise floor. The median tolerates two loud windows around an attack.
For the next window, multiply it by four (12 dB headroom) and clamp the
result to 0.000125–0.0005 RMS. Louder rooms keep the original threshold.
Digital silence, invalid input, reference suppression and a new session
clear the estimate. No audio or levels persist across sessions.

During startup, before five rejected windows are available, a previously
confirmed note may continue down to 0.000125 RMS. Require the new estimate
within 15 cents of the confirmed median and raw periodicity of at least 0.94.
A blank breaks continuity. The learned floor takes precedence once available.
A faint attack still needs calibration. The activity signal sent to the
attempt observer keeps its separate 0.005 threshold.

Below 0.0005 RMS require harmonic evidence at every pitch and reject
candidates within 0.5 Hz of a multiple of 50 or 60 Hz. This limits new
mains hum detections and can also exclude very faint notes in those bands.
Quiet low notes need extra evidence. For a nearly sinusoidal hum the signal
inverts every half cycle. Compare the normalized correlations at a full
cycle and a half cycle on the original centered samples. Their sum must
exceed 0.03 below the thresholds in the table, or a coherent second
partial must contribute over 0.1% of power. Below 16 samples per cycle
use only the partial check, as rounding the half-period can misclassify
a pure tone. The partial check also admits quiet pizzicato with very little harmonic content. Goertzel measures a single
partial over whole fundamental cycles to prevent a pure 40/50/60 Hz
hum leaking into its second partial.
A very weak, nearly pure bass note can still be missed. Harmonic machinery
or sustained background music can still mimic an instrument.

| Frequency         | RMS sufficient without harmonic evidence |
| ----------------- | ---------------------------------------- |
| below 55 Hz       | 0.006                                    |
| 55 to below 90 Hz | 0.008                                    |
| 90 through 125 Hz | 0.005                                    |
| above 125 Hz      | 0.0005                                   |

The final minimum clarity stays 0.88 below 100 Hz and 0.90 at or above
100 Hz. A raw candidate below 0.50 cannot trigger a retry. A weak pluck
up to 1 kHz gets a second estimate after moving-average smoothing over
five samples (12 below 0.65 clarity). It must agree within 50 cents.

For a candidate through 125 Hz with clarity below 0.96 and less than 10%
power in its fundamental, first check the upper partials. Even with higher clarity, retry when the second partial
exceeds half of signal power and all checked odd partials are weak.
A 12-sample
moving average and a one-pole high-pass filter suppress hiss and rumble.
Accept a clearer estimate within 50 cents of the original note or its
upper octave. The upper octave can also win when the original has no
appreciable odd partials. Both still need the normal clarity threshold.
If this check is inconclusive the regular retry remains available.

A loud second harmonic can produce an early correlation peak. To move
a new reading down an octave, require a correlation improvement over
0.015 at double the period, agreement across the next pair of cycles
and evidence of an odd partial (1, 3, 5 or 7 above 0.5% power). This
rejects unrelated resonances during decay.

A weaker odd partial above 0.1% can also identify the root when its second
partial exceeds 10% power. Require at least nine cycles at the lower pitch,
a raw clarity of at least 0.97 for fewer than 20 cycles and correlation at the
longer period of at least 0.98 with a gain over 0.003. Check the next pair of
cycles as above. If the second partial dominates, a peak near the half-period
can be shifted by the phase of the root. Interpolate the full-period peak
before publishing so the error does not propagate through the median.
Require correlation of at least 0.995, over 90% power at the second partial
and less than 0.02% combined at the fourth and sixth. This avoids moving
estimates from richer spectra with multiple peaks.

When the lower pitch was already confirmed, allow a weaker partial above
0.06% if the longer
period passes the full clarity gate. The hint comes from the existing
median history. Silence and suppressed playback clear it.

Above 1 kHz, refine the short periods up to twice the estimate with a
Hann-windowed sinc on the correlation peaks. A five-tap binomial filter attenuates
folded harmonics near the top of the calibrated range. Near B8, direct parabolic
interpolation of a peak with only five or six samples per cycle can
miss the fundamental or shift it outside ±8 cents.

The first pitch normally needs three readings (16,384 samples). Two windows
suffice when both have clarity ≥ 0.97, their estimates agree within 12 cents
and each fresh half has normalized correlation ≥ 0.9 at the candidate period.
This checks distinct samples despite the overlap. The earliest result arrives
at 12,288 samples (256 ms at 48 kHz or 279 ms at 44.1 kHz).
The three-reading minimum still applies to the octave correction hint.
A single jump above 150 cents is held. A second consistent strong jump can
replace the median history, except within 50 cents of an octave or an upward third or fourth harmonic, where
a fading partial can masquerade as a second string. Otherwise the second
jump clears history. Silence always clears both history and confirmation.
While a reference tone suppresses detection, the handler clears the published
frequency instead of leaving the previous reading on screen.
The first blank clears the displayed note. Further blanks reuse the same
React state while detection and history reset continue on every window.
Repeated valid readings still get distinct IDs for latching and release.

Keep the last confirmed frequency for up to seven hops through a noisy
transition. The first jump is held as before. During reacquisition, a common
subharmonic can match an outgoing odd partial even when no new string
produces that note. Check the new root, third partial and possible 50/60 Hz
interference before accepting a conflicting lower estimate. The guard can
only reject a candidate. It cannot supply a pitch. Below the normal startup
level, on reference playback or when the session ends this history clears.

## Cent accuracy

`accuracy.recordings.test.ts` checks both signs of 1, 3, 5, 7, 8, 9, 10, 15
and 25 cents on seven instrument targets. At 44.1 and 48 kHz the synthetic
fundamental is known exactly. Require <0.5 cent absolute error, green through
7 and no green from 9. At 8, measurement error can land on either side.
Analyzer tests verify the inclusive mathematical boundary independently.

The same offsets resample seven real recordings relative to sustained spectral
references. Each reading is counted once as raw in-band, held display only,
pass only or outside. A shifted recording can cross the target during decay
or vibrato, so green outside its nominal band is diagnostic. It cannot establish
an instantaneous false positive. Report misses separately and check ±25
for no green. Run `npm run test:recordings` for per-offset counts.

## Room and microphone checks

`room.recordings.test.ts` adds eleven [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
clips in `fixtures/room/`. Decode with `afconvert -f WAVE -d LEI16@44100 -c 1`,
then extract 66,150 frames from each stated start. No normalization on disk.

- Freesound HQ MP3 previews of [Electric Fan 02 by unfa](https://freesound.org/people/unfa/sounds/170869/) from 3 s, [Road Crossing by Ultra-Edward](https://freesound.org/people/Ultra-Edward/sounds/810887/) from 4.5 s and [Medium Crowd Walla by IENBA](https://freesound.org/people/IENBA/sounds/867051/) from 15 s. Use these clips for regression testing. The fan author requests no generative model training.
- Three other takes from the solo violin, cello and double bass sets below use the same CC0 sources and preparation. The first run on these held-back takes exposed an octave error under fan noise. They now form part of the regression set and share recording setups with the earlier suites.
- [FreePats Spanish classical guitar by Roberto](https://github.com/freepats/spanish-classical-guitar/tree/6f4eb1b092acc88f5448cea1a0001bd07b971af8) from 0 s, `samples/E2.flac` and `samples/E4.flac`, recorded with an AKG Perception 120. Hann DFT over 0.1–1.1 s within 2 Hz of rounded nominal pitch at 0.02 Hz steps gives 82.44 and 329.84 Hz. This extra source was used to develop the noise retry.
- [Osiris Piano by Versilian Studios and Karoryfer](https://github.com/sfzinstruments/Osiris_Piano/tree/18c6afccb60cff458edbf7c394571783e074e1e9) from 0 s, `UC/X/Piano_UC_MicX_A3_vl2.flac`. A/B/C correspond to inside, edge and outside (manual p. 8). Mapping MIDI 69, measured 440.96/440.98/441.00 Hz. The same note uses three different microphones. This controls for timbre and position together. No distance in metres is known.

Mix reflections after 23, 71 and 143 ms at gains 0.35, 0.18 and 0.09.
Test a 15 dB signal-to-noise ratio, then model greater distance by attenuating
the instrument in 6 dB steps against a fixed crowd, with a neighbour 20 dB
quieter than the string. A separate transition starts a second recording
at 750 ms while the first decays. These are digital mixes.

For a confirmed note above 125 Hz and through 1 kHz with raw clarity ≥ 0.8,
at least half the power at the fundamental and agreement within 15 cents,
a half-period moving average plus high-pass retry can reject traffic noise.
The retry must agree with history and meet normal clarity. Within 0.5 Hz
of 50/60 Hz reject a motor-like spectrum when power at 2/3 and 4/3 of the
candidate together exceeds 0.3% and the third harmonic. A string with a
simultaneous fourth can mimic this pattern. Other fans can still pass.

## Local input advice

Six consecutive rejected windows of the same kind (about 0.6 s including
the first window at 44.1/48 kHz) can replace the idle hint. Below 0.00005
RMS, stay quiet. Up to the initial 0.0005 floor, only correlated input
(lag-one similarity ≥0.8) suggests moving closer. Above that floor,
broadband input suggests a quieter spot. For other unclear signals, try
muting the other strings. These are troubleshooting steps. Several tones
can also produce a valid estimate and pass through normally.

Only a category crosses back to the UI alongside a blank. Silence, a
candidate, reference playback and a fresh session clear the streak.
No new reading ID, saved levels, telemetry or pitch overrides come from
a change in advice. Run `e2e/help.spec.ts` for both locales.

## Adaptive sensitivity

`src/audio/adaptive.recordings.test.ts` runs the 38 takes from
`src/test/recordingCorpus.ts` at −72 dBFS RMS mixed with −94 dBFS seeded
noise, including 28,672 samples of noise before onset. Round the mix to
16-bit PCM. With the fixed threshold no take registered. After calibration
34 takes registered at least once, with 323 correct readings and no wrong
notes in 836 windows including the lead-in. The test enforces those
minimums separately for each instrument with independent time budgets. Correct means within 50 cents
of the take reference. The tuning target remains ±8 cents. These levels
are simulated and device input gain varies.

Recheck noise-only controls after calibration, including real fan, traffic
and crowd recordings at fixed and rising levels. Separate tests cover
quiet–loud–quiet changes at 44.1 and 48 kHz and suppression during playback.

### Additional stress cases

Use the same 38 clips with independent spectral references. Each single-note
mix has 15 overlapping analysis windows at 44.1 kHz. Count readings within
50 cents of the reference separately from wrong notes and octave errors.
These counts compare against accc1a1. Keep independent thresholds per
instrument for fading, noise and overtone tests.

- Immediately start a −52 dBFS take with a linear-in-dB fade of 24 dB
  across the recording. Correct windows rose from 198 to 379 of 570.
  Each instrument has its own floor and no wrong notes are allowed.
- Mix each −40 dBFS take with an existing −48 dBFS room recording,
  ramping the background gain from −18 to 0 dB. Round to 16-bit samples.
  Fan errors fell from 42 to 4. Traffic and crowd each produced zero.
- Reinforce even partials with a half-period delayed copy at 0.8 gain.
  Normalize to −28 dBFS. Correct windows rose from 243 to 299 of 570
  and wrong windows fell from 146 to 74. All 74 remaining errors were
  octaves. The dominant partial can mask the root entirely.
- After eight hops start the nearest distinct recorded pitch for the
  same instrument as the previous note decays. Reject intermediate notes
  and returns to the first note after switching. All 38 transitions now
  reach the second note. Intermediate errors fell from 20 to zero.
- Check phase-shifted synthetic bass tones at 44.1 and 48 kHz around the
  ±8-cent target. Require actual detections alongside the no-green check.

These are offline mixes of existing recordings. They do not establish
performance on live phone microphones or in a rehearsal space.

## Recorded guitar and bass

Run `npm run test:recordings` for per-take results. All recording suites run under
`npm run check`. The original [low bass cases](../../../fixtures/recorded-bass/README.md)
also run at −60 dBFS, with boosted even partials and in the combined noise test.
The additional 12 mono clips in `fixtures/recorded-strings/`
are [CC0](https://creativecommons.org/publicdomain/zero/1.0/) single plucks by
Karoryfer Lecolds. Each file contains the first 66,150 frames at 44.1 kHz.
Conversion kept the high 16 bits of each signed PCM24 sample. Remove the local
prefix to find each original in its pinned source directory.

- `guitar-` comes from [Shinyguitar, acoustic microphone](https://github.com/sfzinstruments/karoryfer.shinyguitar/tree/57243cca85277dbcc120ce17c6178032f93c80f3/Samples/acoustic) ([license](https://github.com/sfzinstruments/karoryfer.shinyguitar/blob/57243cca85277dbcc120ce17c6178032f93c80f3/LICENSE)).
- `bass-` comes from [Growlybass, direct pickup](https://github.com/sfzinstruments/karoryfer.growlybass/tree/4f483268fc66b5a6d5781d421c0d11b8d08d3fc6/sustain) ([license](https://github.com/sfzinstruments/karoryfer.growlybass/blob/4f483268fc66b5a6d5781d421c0d11b8d08d3fc6/LICENSE)). Its filenames use written pitch, one octave above sounding pitch.

The references in `recordedStrings.test.ts` approximate the sustained note.
Independently of pitchy, scan the first four partials over 0.25–1.25 s with
a Hann window, ±60 cents around the nominal pitch in one-cent steps. Divide
the strongest peak's frequency by its harmonic number. Pitch drifts through
attack and decay. Use the per-take reference for tracking error and the
equal-tempered target for the tuner's green indication.

Each condition covers 12 takes × 15 overlapping windows. `correct` counts
window ends where the production handler shows a frequency within 50 cents
of the reference. `tracked` counts takes with at least one such reading.
Missing windows include the first one or two needed for confirmation. An octave
error is within 50 cents of a nonzero octave shift. Median absolute cents
uses all non-null readings. First correct time is audio time from the start
of the excerpt. Green follows the existing display and target-pass logic.

RMS levels use 1.0 as the 0 dBFS reference. Added seeded white noise has
the specified whole-clip SNR. Mixing in a half-period delayed copy at half
gain boosts even relative to odd partials by about 9.5 dB. These treatments
share the same performances. They cannot characterize room acoustics,
phone microphone response or population-level accuracy.

Each of the ten profiles must track all 12 takes, with at least three correct windows
per take, first reading under 600 ms, median absolute error under 20 cents
and no wrong notes. The separate ±45 cent controls must never turn green.
A tracking score measures frequency recognition. The green target still
uses ±8 cents.

## Recorded ukulele and bowed strings

`ukuleleBowed.recordings.test.ts` adds 26 single notes and two percussive
controls to `fixtures/recorded-strings/`. Each source is CC0. Strip the
instrument prefix for the upstream filename, except for the Freesound IDs.

| Instrument       | Source and original directory                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenor ukulele    | [Mateusz Dąbrowski, FreePats 2026-08-11](https://freepats.zenvoid.org/GuitarFamily/ukulele.html), [WAV release](https://github.com/freepats/ukulele1/releases/tag/2026-08-11), `samples/`. Four high-G tuning pitches, body tap and muted strum. The source bank high-passes the pitched samples.                                                                                                                         |
| Solo violin      | [Versilian Studios VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/52ceb8232052f43e60090dbdccc6eff7d0252ac2/Strings/Solo%20Violin), `Arco Vib/` and `Pizz/`                                                                                                                                                                                                                                                         |
| Solo viola       | Déneb Parera, recorded by Miquel Parera (neix) for [heritage1](https://freesound.org/people/neix/packs/43493/). Public HQ MP3 previews of [F3](https://freesound.org/people/neix/sounds/805549/), [F4](https://freesound.org/people/neix/sounds/805550/), [G3](https://freesound.org/people/neix/sounds/805553/) and [G4](https://freesound.org/people/neix/sounds/805554/). The source includes fades and normalization. |
| Solo cello       | [Karoryfer × bigcat](https://github.com/sfzinstruments/karoryfer-bigcat.cello/tree/6fd75fbfc1dbb3109bf26220ba1adea46188a18b/Samples), `sus/` and `pizzcato/`                                                                                                                                                                                                                                                              |
| Solo double bass | [Versilian Studios VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/52ceb8232052f43e60090dbdccc6eff7d0252ac2/Strings/Solo%20Contrabass), `SusNV/` and `Pizz/`                                                                                                                                                                                                                                                        |

Use macOS `afconvert -f WAVE -d LEI16@44100 -c 1` to decode each take.
Keep the first 66,150 frames, padding only the two percussive controls with
silence. The tests use sounding MIDI numbers. The cello and double-bass
source names sit an octave below sounding pitch. To estimate reference Hz
independently, inspect spectral peaks in a Hann window from 0.1 to 1.1 s
and divide the dominant string partial by its harmonic number. Check
adjacent harmonics for a missing fundamental. A steady reference
approximates vibrato and the pitch drift of a decaying pluck.

Run the original excerpt, −50 dBFS, −24 dBFS with 12 dB SNR, −24 dBFS
with stronger even partials, and all three stresses together at −50 dBFS.
Each profile has 390 windows including attack, confirmation
per take and decay. Report correct readings, tracked takes, octave errors,
misses, time to first reading, median error and green windows. Instrument
limits keep regressions visible even when another instrument improves.
Every take must register before 1.1 s with median absolute error below
25 cents and zero wrong notes. Original excerpts need at least six
correct windows each. A fast pluck under added noise may register only
once after the three-window confirmation.
The two percussion controls must stay blank. Naturally flat viola F4 and
G4 must be tracked without marking their nominal targets green.

## Pipeline modules

| File                    | Role                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `micStream.ts`          | Start session, typed `MicError` / `MicStreamError`, AudioContext + worklet                                                                                                                 |
| `capture-processor.ts`  | 8192-sample ring, 4096-sample checks and reduced copying in sustained silence                                                                                                              |
| `pitchDetector.ts`      | `detectPitch`, `minClarityFor`, `frequencyJumpCents`                                                                                                                                       |
| `pitchCorrelation.ts`   | Normalized similarity, short-period refinement and single-partial power                                                                                                                    |
| `micWindowHandler.ts`   | Median of last 5; one jump &gt; 150¢ is ignored, a second jump or silence clears                                                                                                           |
| `captureHealth.ts`      | Foreground callback deadlines, bounded recovery and clipping hints                                                                                                                         |
| `micSessionControl.ts`  | `beginMicSession` / `stopMicSession` (status + teardown)                                                                                                                                   |
| `useMicControls.ts`     | Hook wiring start/stop + resume + autostart                                                                                                                                                |
| `autoStart.ts`          | `shouldAutoStart`: idle and not stopped by the user                                                                                                                                        |
| `usePitch.ts`           | Public `{ status, error, frequency, clarity, start, stop }`                                                                                                                                |
| `pitchState.ts`         | `PitchStatus`, `PitchState`                                                                                                                                                                |
| `pitchGate.ts`          | Suppress detection while reference tone plays                                                                                                                                              |
| `referenceTone.ts`      | Instrument preview; highpass is `REFERENCE_HIGHPASS_HZ` (20), below bass B0. A new note fades the previous one out over `REFERENCE_SWITCH_FADE_S` (30 ms) so a quick switch does not click |
| `appResume.ts`          | Visibility / pageshow resume handlers, reports `hiddenMs`                                                                                                                                  |
| `audioContextResume.ts` | Bounded `resume()` + `STALE_BACKGROUND_MS` rebuild threshold                                                                                                                               |
| `worklet-types.d.ts`    | Worklet typings                                                                                                                                                                            |

## Local observation

The optional `MicObserver` receives capture transitions and one observation per
active window before React batching. `inspectWindow` shares pitch detection
with the display. It checks the centered signal against the fixed 0.005 RMS
activity threshold, even when the tuner can recognize fainter strings. Suppressed tones are blank and outliers break the diagnostic hold.
No samples cross the observer interface. The display median and confirmation
rules stay independent of [attempt metrics](analytics.md).

## Session lifecycle

`idle` → `starting` → `listening` | `error`. Cancel during startup and Stop
during listening return to `idle` and leave autostart off until a manual start
or a new page load.

`beginMicSession` owns a fresh AbortController for each generation. The
capture mode is requested before `getUserMedia`. The first hardware request
waits one microtask so a StrictMode replay can discard a superseded start.
Cancellation cannot dismiss the browser's permission prompt. Any tracks
granted afterwards are stopped immediately. A pending worklet load cannot
keep the microphone or audio context open after cancellation. A successful
start hands ownership to the session. Stop detaches listeners, stops tracks,
disconnects the source, removes the ended tracks from the stream and asks a running worklet to return false on its
final quantum. The port and context close on acknowledgement or after
120 ms if the renderer stalls. Stopped sessions ignore queued samples.
Only a visible suspended graph can resume for this final quantum, after
the input is disconnected. Hidden suspended or incomplete graphs close immediately.
Failed starts clear `active` so visibility changes cannot cause a retry loop.

A track that stays muted for two seconds in the foreground uses the same
bounded recovery as a lost input, even if silent windows continue. Unmute
and Stop cancel this check. Muted windows keep the callback watchdog alive but cannot signal recovery or report a note. A second background interval during asynchronous
resume is coalesced by maximum duration and delivered on return.

On iPhone a running Web Audio clock can freeze on return even after the
capture graph is replaced. A connected capture pairs WebKit media suspension
on hidden with release on visible or teardown. This only affects the tuner
web view and leaves the session category with WebKit. The existing stall
deadline still covers a missing bridge or a renderer that cannot recover.

When hidden, a suspended context or an ended track does not start capture.
Returning from a permission prompt of any duration keeps the existing request.
Once access is granted, a long absence can replace even a pending worklet
load. On a short return, an active session tries to resume and restarts on
failure. Losing a context in the foreground also triggers recovery. Deferred
restarts check visibility and generation again before reopening the mic.
A window resize (Duo fold) only calls that soft resume and does not rebuild
the detector.

## Capture health

The first permission request has no deadline. A visibility change while
permission is pending must leave that request alone. After listening begins,
every 8192-sample callback resets the two-second deadline, including silence,
rejected notes and suppressed previews. This allows more than twenty normal
hops at 44.1–48 kHz. Backgrounding pauses the deadline. A confirmed resume
starts a fresh interval. Stop, errors and unmount release the timer and listeners.

A missing callback or a foreground stream loss permits one automatic rebuild
per manual Start or initial autostart. The replacement must open within five
foreground seconds and produce a callback within two seconds of opening.
Failure closes the capture and leaves Start available. A late permission
result from that generation is stopped. An initial denial or busy input
never triggers automatic retries. `NotReadableError` may mean another app is
using the microphone. The hint is tentative and the error stays `unavailable`.

Clipping means at least 41 adjacent pairs at the same rail (absolute sample
0.99995–1, including positive 16-bit full scale) in each of three consecutive
fresh 4096-sample hops. The threshold avoids counting isolated peaks and the
overlap twice. A clean hop, gap over 250 ms, suppression or suspension breaks
the sequence. The hint leaves note and direction feedback intact. This is a
digital clipping heuristic and cannot diagnose every analog overload.

## Long background (10+ min)

The OS reclaims the audio hardware while the app idles in the background, and
the old graph never produces sound again — `resume()` may even resolve into a
`running` context that stays silent, or leave its promise pending forever.

- Every `resume()` goes through `resumeAudioContext` (1.5 s cap, returns whether
  the context actually runs). Nothing awaits a bare `AudioContext.resume()`.
- `appResume` measures `hiddenMs` (Infinity for bfcache restores) and passes it
  to handlers.
- Past `STALE_BACKGROUND_MS` (30 s) the mic restarts via `beginMicSession`.
  Preview audio has a separate lifetime and never opens a context on foreground return.
- `releaseContext` closes the discarded context — Safari allows only a handful
  of live `AudioContext`s, so leaking them eventually kills playback outright.
- `MicSession.resume` fails fast when tracks are `ended` or `muted`, which is how
  iOS reports capture the system took away.

Platform note: measured on an Android emulator (Pixel 6 AVD) the graph survives
10 minutes of background untouched — the context stays `running`, `currentTime`
keeps advancing, tracks stay `live`, and both tone and mic work without a
rebuild. The teardown is a WKWebView behaviour, so on Android the rebuild is
precautionary (it still covers real devices, which cut background mic capture).

`useMicControls`: Start always rebuilds the session (dead/suspended sessions can
leave a non-null ref). Unmount stop is separate from resume registration so
dependency churn does not kill the mic. Unmount does not set `stoppedByUser`.

## Autostart

`shouldAutoStart({ status, stoppedByUser })` is true only when `status` is
`idle` and the user has not pressed Stop or Cancel. On mount, `useMicControls` calls the
existing `start` once when that is true.

`stoppedByUser` is memory only. Stop and Cancel set it. The next page load starts again.
`starting`, `listening`, and `error` do not call `start` again, and there is no
retry timer. A denied or missing mic keeps the existing error copy and the
Start button. Background resume still restarts an active session and does not
restart one the user stopped.

Mic constraints and the 8192-sample window are unchanged.

## Reference playback

For a cold preview, each partial uses a damped sine/cosine rotation and
a separate attack recurrence. Near a Float32 rounding boundary the direct
envelope formula resolves the sample. Random phase, tuning, gain and the
cached buffer lifetime are unchanged.

A string or editor tap calls `playReferencePitch` once. Route selection and
Web Audio activation begin in the tap handler. Playback waits for both and only
the latest tap can start a note. A failed resume and a frozen audio clock share
a single retry on a new context. The first attack has no added delay.

A one-shot check after 250 ms compares `currentTime` with its value at the
attack. A stalled graph releases only its own pitch suppression extension.
An expired note, a hidden page or a newer tap cancels replay. A moving clock
alone cannot verify an acoustic speaker route.

Every foreground return drops the old preview graph, since even a short
interruption can leave a silent context. After 30 s without a tap, playback
also closes the context and clears its 16-entry buffer cache. A wall-time check
on tap covers suspended timers. None of these paths restarts microphone capture.

## iOS ring/silent switch

WKWebView defaults Web Audio to an Ambient session, so the hardware ring/silent
switch mutes reference tones even when `AudioContext.state === "running"`.

`src/platform/audioSession.ts` sets `navigator.audioSession.type` to `playback`
before each tone, or `play-and-record` while the mic is open (Web Audio Session
API, iOS 17+). The native shell then lifts that capture route off the earpiece.

Do **not** call `setCategory` or `setActive` on the app `AVAudioSession` around
tones — that interrupts WebKit's session and can silence output entirely
(observed on iOS 26).

`play-and-record` keeps the mic open and ignores the silent switch, and it also
routes playback to the **earpiece** (the call speaker). While capture is
active, `reassertAudioSession` waits for the `AudioSession` plugin to move
output from the built-in receiver to the loudspeaker before the note starts.
Treat the web session type and the native route as best effort. A failed
type assignment must still allow capture, playback and Stop. The bridge
gets 500 ms to answer a speaker request so a lost reply cannot hang the tap.

On iOS only the built-in receiver qualifies. An external input also rules out
an override because selecting the speaker can replace the input. The plugin
observes category and route changes, including overrides, and verifies the
port after an interruption ends or the app returns to the foreground.
Background and interruption release the override and pending checks.
A change during setup or a transient failure gets one more check after
140 ms. Stop removes observers and releases the app's override. WebKit
keeps control of the category.

On Android only foreground capture in communication mode qualifies. The
plugin leaves external devices under system control and clears its own
selection when a headset appears. A successful selection request can precede
the device change. Wait for confirmation, retry once after 140 ms, and
finish pending calls after another 140 ms if no confirmation arrives.
Pause, Stop and destruction cancel checks and unregister callbacks.
API 24–30 uses the legacy speakerphone switch.

| Trigger                      | Call                              |
| ---------------------------- | --------------------------------- |
| Before each preview tap      | `reassertAudioSession()`          |
| Mic session listening        | `setAudioSessionMode('capture')`  |
| Mic session stopped / failed | `setAudioSessionMode('playback')` |

## Patterns

- Worklet posts windows; main thread detects pitch — no UI here.
- Components call `state.pitch.start/stop` only.
- `pitchDetector.test.ts` covers all 108 notes at 44.1 and 48 kHz, including ±45 cents, weak fundamentals at C0/B0 and loud upper partials. A phone microphone may attenuate the lowest notes. Check hardware separately.

## Open when

Mic permission UX, detection quality, window size, AGC mistakes, start/stop bugs,
reference tone interference with listening, silent-switch playback on iOS,
or tones playing from the earpiece while the mic is open.

## See also

- [core-signal.md](core-signal.md) — pluck synth + display stabilizer (via state)
- [core-music.md](core-music.md) — Hz / cents math
- [state.md](state.md) — consumes `usePitch`
- [testing.md](testing.md) — oscillator mic stub
- [native-shell.md](native-shell.md) — the Swift side of the audio session
