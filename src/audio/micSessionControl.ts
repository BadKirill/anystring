import type { Dispatch, SetStateAction } from 'react'

import type { createCaptureHealth } from './captureHealth'
import { setAudioSessionMode } from '../platform/audioSession'
import {
  createMicRequest,
  MicStreamError,
  startMicSession,
  type MicSession,
  type MicRequest,
} from './micStream'
import type { CaptureOrigin, MicObserver, PitchState } from './pitchState'

const IDLE_STATE: PitchState = {
  status: 'idle',
  error: null,
  frequency: null,
  clarity: null,
}

export type MicGeneration = MicRequest | null

export interface SessionRefs {
  active: { current: boolean }
  session: { current: MicSession | null }
  generation: { current: MicGeneration }
  health?: ReturnType<typeof createCaptureHealth>
}

function isStale(refs: SessionRefs, generation: MicGeneration): boolean {
  return !refs.active.current || refs.generation.current !== generation
}

function onStreamLoss(
  refs: SessionRefs,
  generation: MicGeneration,
  restart: () => void,
): () => void {
  return () => {
    const canRestart = () =>
      !isStale(refs, generation) && document.visibilityState !== 'hidden'
    if (!canRestart()) return
    window.setTimeout(() => {
      if (canRestart()) restart()
    }, 0)
  }
}

function stalled(
  refs: SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
): void {
  stopMicSession(refs, setState)
  setState({ ...IDLE_STATE, status: 'error', error: 'unavailable', issue: 'stalled' })
  observe?.({ kind: 'interruption' })
}

function failedStart(
  refs: SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
  error: unknown,
  origin: CaptureOrigin,
  observe?: MicObserver,
): void {
  refs.active.current = false
  refs.generation.current?.controller.abort()
  refs.generation.current = null
  refs.health?.failed()
  const reason = error instanceof MicStreamError ? error.reason : 'unavailable'
  const issue = error instanceof MicStreamError ? error.issue : undefined
  setAudioSessionMode('playback')
  setState({ ...IDLE_STATE, status: 'error', error: reason, issue })
  if (issue === 'busy')
    observe?.({ kind: 'health', report: { action: 'capture-busy', result: 'hint' } })
  observe?.({ kind: 'error', origin, failure: reason })
}

function activityReporter(
  refs: SessionRefs,
  generation: MicRequest,
  observe?: MicObserver,
) {
  const sent = new Set<string>()
  return (result: 'idle' | 'active') => {
    if (
      isStale(refs, generation) ||
      sent.has(result) ||
      document.visibilityState === 'hidden'
    )
      return
    sent.add(result)
    observe?.({ kind: 'health', report: { action: 'capture-idle', result } })
  }
}

export function beginMicSession(
  refs: SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
  handleWindow: (samples: Float32Array, sampleRate: number) => void,
  restart: () => void,
  observe?: MicObserver,
  origin: CaptureOrigin = 'restart',
): void {
  if (!refs.active.current) {
    return
  }
  refs.generation.current?.controller.abort()
  const generation = createMicRequest()
  generation.activity = activityReporter(refs, generation, observe)
  refs.generation.current = generation
  refs.session.current?.stop()
  refs.session.current = null
  setState({ ...IDLE_STATE, status: 'starting' })
  if (origin === 'restart') observe?.({ kind: 'interruption' })

  setAudioSessionMode('capture')
  const publish = (samples: Float32Array, rate: number, muted = false): void => {
    if (isStale(refs, generation)) return
    if (muted) samples.fill(0)
    refs.health?.window(samples, muted)
    handleWindow(samples, rate)
  }
  const health = refs.health?.open(origin, restart, () => {
    stalled(refs, setState, observe)
  })
  const lost = onStreamLoss(refs, generation, health?.lost ?? restart)
  startMicSession(publish, lost, generation).then(
    (session) => {
      if (isStale(refs, generation)) {
        session.stop()
        return
      }
      refs.session.current = session
      health?.listening()
      setAudioSessionMode('capture')
      setState({ ...IDLE_STATE, status: 'listening' })
      observe?.({ kind: 'listening', origin })
    },
    (error: unknown) => {
      if (isStale(refs, generation)) {
        return
      }

      failedStart(refs, setState, error, origin, observe)
    },
  )
}

export async function resumeMicSession(refs: SessionRefs): Promise<boolean> {
  const session = refs.session.current
  if (!refs.active.current || !session) {
    return false
  }
  const generation = refs.generation.current
  const ok = await session.resume()
  if (isStale(refs, generation) || refs.session.current !== session) {
    return false
  }
  if (ok) {
    refs.health?.resume()
    setAudioSessionMode('capture')
  }
  return ok
}

export function stopMicSession(
  refs: SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
): void {
  refs.active.current = false
  refs.generation.current?.controller.abort()
  refs.generation.current = null
  refs.health?.stop()
  setState(IDLE_STATE)
  refs.session.current?.stop()
  refs.session.current = null

  setAudioSessionMode('playback')
}
