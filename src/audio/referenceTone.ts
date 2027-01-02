import { pitchToFrequency, type Pitch } from '../core/music'
import { PLUCK_VOICES, type PluckInstrument } from '../core/signal/pluckVoice'
import { normalizePluck, synthesizePluck } from '../core/signal/pluckedTone'
import { reassertAudioSession } from '../platform/audioSession'
import { readPreferences } from '../storage/preferencesStore'
import { onAppResume } from './appResume'
import { resumeAudioContext, STALE_BACKGROUND_MS } from './audioContextResume'
import { suppressPitchDetection } from './pitchGate'

// Below the lowest preset fundamental (five-string bass B0) so the preview
// keeps that fundamental instead of sounding an octave higher.
export const REFERENCE_HIGHPASS_HZ = 20
// Long enough to hide a waveform cut on a low bass note, short enough to feel instant.
export const REFERENCE_SWITCH_FADE_S = 0.03
const OUTPUT_GAIN = 0.88
// Allow startup and coarse Web Audio clock precision without delaying the attack.
const CLOCK_CHECK_MS = 250

interface LiveTone {
  readonly nodes: AudioNode[]
  readonly output: GainNode
  readonly source: AudioBufferSourceNode
  readonly startedAt: number
  readonly fadesIn: boolean
  cleanup: ReturnType<typeof setTimeout> | null
}

interface Preview {
  readonly pitch: Pitch
  readonly instrument: PluckInstrument
  readonly route: Promise<void>
}

let context: AudioContext | null = null
let latest: Preview | null = null
let lastUseMs = 0
let expiry: ReturnType<typeof setTimeout> | undefined
let clockCheck: ReturnType<typeof setTimeout> | undefined
let active: LiveTone | null = null
let retiring: LiveTone[] = []
const bufferCache = new Map<string, AudioBuffer>()
const MAX_CACHED_TONES = 16

export function resetReferenceAudio(): void {
  latest = null
  releaseContext()
}

function releaseContext(): void {
  clearTimeout(expiry)
  clearTimeout(clockCheck)
  expiry = undefined
  clockCheck = undefined
  clearPlayback()
  const previous = context
  context = null
  bufferCache.clear()
  if (previous && previous.state !== 'closed') {
    void previous.close().catch(() => undefined)
  }
}

function getContext(): AudioContext {
  // Mobile timers may stop while the OS reclaims the output device.
  const now = Date.now()
  if (context && (context.state === 'closed' || now - lastUseMs >= STALE_BACKGROUND_MS)) {
    releaseContext()
  }
  context ??= new AudioContext()
  lastUseMs = now
  clearTimeout(expiry)
  clearTimeout(clockCheck)
  expiry = setTimeout(resetReferenceAudio, STALE_BACKGROUND_MS)
  return context
}

function disconnectTone(tone: LiveTone): void {
  clearTimeout(tone.cleanup ?? undefined)
  tone.cleanup = null
  for (const node of tone.nodes) {
    node.disconnect()
  }
}

function clearPlayback(): void {
  const ending = active
  active = null
  if (ending) {
    disconnectTone(ending)
  }
  for (const tone of retiring) {
    disconnectTone(tone)
  }
  retiring = []
}

function gainNow(tone: LiveTone, now: number): number {
  if (!tone.fadesIn) {
    return OUTPUT_GAIN
  }
  const elapsed = Math.max(0, now - tone.startedAt)
  return OUTPUT_GAIN * Math.min(1, elapsed / REFERENCE_SWITCH_FADE_S)
}

function stopSource(source: AudioBufferSourceNode, when: number): void {
  try {
    source.stop(when)
  } catch (error: unknown) {
    if (!(error instanceof DOMException)) {
      throw error
    }
  }
}

function retireTone(ctx: AudioContext, tone: LiveTone): void {
  const now = ctx.currentTime
  const end = now + REFERENCE_SWITCH_FADE_S
  tone.output.gain.cancelScheduledValues(now)
  tone.output.gain.setValueAtTime(gainNow(tone, now), now)
  tone.output.gain.linearRampToValueAtTime(0, end)
  stopSource(tone.source, end)
  if (tone.cleanup) {
    clearTimeout(tone.cleanup)
    tone.cleanup = null
  }
  retiring.push(tone)
  tone.cleanup = setTimeout(
    () => {
      disconnectTone(tone)
      retiring = retiring.filter((item) => item !== tone)
    },
    REFERENCE_SWITCH_FADE_S * 1000 + 40,
  )
}

function pluckBuffer(
  ctx: AudioContext,
  frequency: number,
  instrument: PluckInstrument,
): AudioBuffer {
  const key = `${instrument}:${String(frequency)}`
  const cached = bufferCache.get(key)
  if (cached) {
    bufferCache.delete(key)
    bufferCache.set(key, cached)
    return cached
  }
  const voice = PLUCK_VOICES[instrument]
  const samples = normalizePluck(
    synthesizePluck(frequency, ctx.sampleRate, voice.durationS, voice),
    0.92,
  )
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
  buffer.copyToChannel(samples, 0)
  bufferCache.set(key, buffer)
  if (bufferCache.size > MAX_CACHED_TONES) {
    const oldest = bufferCache.keys().next().value
    if (oldest !== undefined) bufferCache.delete(oldest)
  }
  return buffer
}

function keepFundamental(ctx: AudioContext, source: AudioNode): AudioNode {
  const highPass = ctx.createBiquadFilter()
  highPass.type = 'highpass'
  highPass.frequency.value = REFERENCE_HIGHPASS_HZ
  source.connect(highPass)
  return highPass
}

function armOutput(gain: AudioParam, now: number, fadesIn: boolean): void {
  if (!fadesIn) {
    gain.setValueAtTime(OUTPUT_GAIN, now)
    return
  }
  gain.setValueAtTime(0, now)
  gain.linearRampToValueAtTime(OUTPUT_GAIN, now + REFERENCE_SWITCH_FADE_S)
}

function beginTone(
  ctx: AudioContext,
  source: AudioBufferSourceNode,
  output: GainNode,
  fadesIn: boolean,
  durationMs: number,
): void {
  const now = ctx.currentTime
  armOutput(output.gain, now, fadesIn)
  output.connect(ctx.destination)
  const highPass = keepFundamental(ctx, source)
  highPass.connect(output)
  const tone: LiveTone = {
    nodes: [source, output, highPass],
    output,
    source,
    startedAt: now,
    fadesIn,
    cleanup: null,
  }
  active = tone
  source.start(now)
  tone.cleanup = setTimeout(() => {
    disconnectTone(tone)
    active = null
  }, durationMs + 80)
}

function playTone(ctx: AudioContext, { pitch, instrument }: Preview): () => void {
  const previous = active
  if (previous) {
    retireTone(ctx, previous)
    active = null
  }

  const voice = PLUCK_VOICES[instrument]
  const source = ctx.createBufferSource()
  source.buffer = pluckBuffer(
    ctx,
    pitchToFrequency(pitch, readPreferences().concertPitchHz),
    instrument,
  )
  const output = ctx.createGain()
  const durationMs = voice.durationS * 1000
  beginTone(ctx, source, output, previous !== null, durationMs)
  return suppressPitchDetection(durationMs + 300)
}

function checkClock(
  ctx: AudioContext,
  preview: Preview,
  retry: boolean,
  releaseGate: () => void,
): void {
  const startedAt = ctx.currentTime
  const wallStart = Date.now()
  clockCheck = setTimeout(() => {
    // A successful resume can leave a frozen render clock after an interruption.
    clockCheck = undefined
    if (latest !== preview || ctx.currentTime > startedAt) return
    releaseGate()
    const late =
      Date.now() - wallStart >= PLUCK_VOICES[preview.instrument].durationS * 1000
    if (!retry || late || document.visibilityState !== 'visible') {
      resetReferenceAudio()
      return
    }
    releaseContext()
    void attemptPreview(preview, false).catch(() => undefined)
  }, CLOCK_CHECK_MS)
}

async function attemptPreview(preview: Preview, retry: boolean): Promise<void> {
  const ctx = getContext()
  const [, started] = await Promise.all([preview.route, resumeAudioContext(ctx)])
  if (preview !== latest) return
  if (document.visibilityState === 'hidden') {
    resetReferenceAudio()
    return
  }
  if (!started || ctx.state !== 'running') {
    if (!retry) {
      resetReferenceAudio()
      return
    }
    releaseContext()
    return attemptPreview(preview, false)
  }
  try {
    const releaseGate = playTone(ctx, preview)
    checkClock(ctx, preview, retry, releaseGate)
  } catch (error: unknown) {
    resetReferenceAudio()
    throw error
  }
}

export function playReferencePitch(
  pitch: Pitch,
  instrument: PluckInstrument = 'guitar',
): Promise<void> {
  // Begin both operations inside the gesture, but play only once routing settles.
  latest = { pitch, instrument, route: reassertAudioSession() }
  return attemptPreview(latest, true)
}

// A short interruption can also leave a silent "running" graph. Reopen only on tap.
onAppResume(resetReferenceAudio)
