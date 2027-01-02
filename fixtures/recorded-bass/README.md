# Recorded bass regression fixtures

These are **real electric-bass recordings**, not synthesized tones or recordings
made with a phone. The Freesound files are decoded public HQ MP3 previews of direct
recordings. The other sources were lossless. The committed fixtures are mono
44.1 kHz PCM16 excerpts; no EQ, gain normalization or pitch correction was added.

| File                     | Original / CC0                                                                                                                                                                                                        | Source excerpt                     | Expected note                                                                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `b0-fretless-neck.wav`   | [mrforfs, Freesound 412140](https://freesound.org/people/mrforfs/sounds/412140/) · [HQ preview](https://cdn.freesound.org/previews/412/412140_7979721-hq.mp3)                                                         | 0.92–2.42 s, open B, neck pickup   | B0; settles near 30.79 Hz                                                                                                                                                           |
| `b0-fretless-bridge.wav` | [mrforfs, Freesound 412135](https://freesound.org/people/mrforfs/sounds/412135/) · [HQ preview](https://cdn.freesound.org/previews/412/412135_7979721-hq.mp3)                                                         | 0.92–2.42 s, open B, bridge pickup | B0; settles near 30.89 Hz                                                                                                                                                           |
| `e1-yamaha.wav`          | [Andrea Biasior, FreePats Yamaha RBX](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html) · [finger E.flac](https://raw.githubusercontent.com/freepats/electric-bass-YR/main/samples/finger/E.flac) | 0–1.5 s, finger pluck              | E1; near 41.20 Hz after attack                                                                                                                                                      |
| `a0-swagbass.wav`        | [Karoryfer Swagbass](https://shop.karoryfer.com/pages/free-samples) · [v1.001 a1_p_rr1.wav](https://raw.githubusercontent.com/sfzinstruments/karoryfer.swagbass/v1.001/notes/a1_p_rr1.wav)                            | 0–1.5 s, low string detuned to A   | MIDI 21 = A0 per the [instrument map](https://raw.githubusercontent.com/sfzinstruments/karoryfer.swagbass/v1.001/swagbass.sfz); near 27.72 Hz, intentionally not treated as in tune |

References are approximate estimates from periodicity and harmonics of the
source recordings, not values produced by Anystring. The pitch can move during
the attack and decay. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
allows these excerpts to be redistributed.

## Running the digital checks

`npm exec vitest -- run src/audio/pitchDetector.recordings.test.ts --silent=false`

The harness feeds 8192-sample windows at a 4096-sample hop through the production
detector and its three-reading confirmation. It reports audio-time latency from
the pluck, correct and missing windows, wrong notes, octave errors and green
target windows. The steady detune and octave negative controls are transformed
copies, not additional real performances. Synthetic C0–B8 coverage remains separate.
The extra profiles replay each take at −60 dBFS, with stronger even harmonics,
and with a combination of low level, stronger even harmonics and 12 dB SNR.

## Verifying a released build on a phone

Use the exact signed iOS or Android build under test. Play the clips from a
separate player through a bass-capable amplifier/monitor at a comfortable level.
A phone or laptop speaker is not a reference for a 31 Hz fundamental. Do not feed
the playback file into the phone directly for this step.

1. Start in a quiet room and keep the phone a fixed distance from the speaker.
   Select the corresponding string in manual mode. Play B0 or E1 three times and
   log the time to the first correct reading, wrong octave and any false green.
2. Target A0 and play the sharp A0 fixture. The reading should identify A0 and
   indicate sharp rather than show a green target.
3. After a correct reading, stop, restart on a different pitch and check there is
   no old green reading. Save a B0 custom setup, relaunch and tune against it again.
4. Repeat with a live open B string if available, then with light background
   noise. Record the phone, OS, app build, input type (speaker or live), and result
   separately. Neither a green CI run nor replay through a speaker proves a live
   bass has been tested.

Keep fixture audio and logs local unless explicitly shared for debugging.
