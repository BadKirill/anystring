import { pitchToMidi, type Pitch } from './notes'

export const A4_FREQUENCY_HZ = 440
const A4_MIDI = 69
const SEMITONES_PER_OCTAVE = 12

export function midiToFrequency(midi: number, concertPitchHz = A4_FREQUENCY_HZ): number {
  return concertPitchHz * 2 ** ((midi - A4_MIDI) / SEMITONES_PER_OCTAVE)
}

// Map a measured frequency onto the analyzer’s fixed A440 scale. Keep the raw
// measurement for clarity, jump detection and the recorded-input pipeline.
export function atStandardPitch(
  frequency: number,
  concertPitchHz = A4_FREQUENCY_HZ,
): number {
  return frequency * (A4_FREQUENCY_HZ / concertPitchHz)
}

export function frequencyToMidiFloat(frequency: number): number {
  return A4_MIDI + SEMITONES_PER_OCTAVE * Math.log2(frequency / A4_FREQUENCY_HZ)
}

export function pitchToFrequency(pitch: Pitch, concertPitchHz = A4_FREQUENCY_HZ): number {
  return midiToFrequency(pitchToMidi(pitch), concertPitchHz)
}
