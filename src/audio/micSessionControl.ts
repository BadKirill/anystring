import type { Dispatch, SetStateAction } from 'react'

import { setAudioSessionMode } from '../platform/audioSession'
import { MicStreamError, startMicSession, type MicSession } from './micStream'
import type { CaptureOrigin, MicObserver, PitchState } from './pitchState'

const IDLE_STATE: PitchState = {
  status: 'idle',
  error: null,
  frequency: null,
  clarity: null,
}

export interface SessionRefs {
  active: { current: boolean }
  session: { current: MicSession | null }

  generation: { current: number }
}

function isStale(refs: SessionRefs, generation: number): boolean {
  return !refs.active.current || refs.generation.current !== generation
}

function onStreamLoss(
  refs: SessionRefs,
  generation: number,
  restart: () => void,
): () => void {
  return () => {
    if (isStale(refs, generation) || document.visibilityState === 'hidden') {
      return
    }
    window.setTimeout(() => {
      if (!isStale(refs, generation)) restart()
    }, 0)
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
  const generation = refs.generation.current + 1
  refs.generation.current = generation
  refs.session.current?.stop()
  refs.session.current = null
  setState({ ...IDLE_STATE, status: 'starting' })
  if (origin === 'restart') observe?.({ kind: 'interruption' })

  setAudioSessionMode('capture')
  const publish = (samples: Float32Array, rate: number): void => {
    if (!isStale(refs, generation)) handleWindow(samples, rate)
  }
  startMicSession(publish, onStreamLoss(refs, generation, restart)).then(
    (session) => {
      if (isStale(refs, generation)) {
        session.stop()
        return
      }
      refs.session.current = session
      setAudioSessionMode('capture')
      setState({ ...IDLE_STATE, status: 'listening' })
      observe?.({ kind: 'listening', origin })
    },
    (error: unknown) => {
      if (isStale(refs, generation)) {
        return
      }

      refs.active.current = false
      const reason = error instanceof MicStreamError ? error.reason : 'unavailable'
      setAudioSessionMode('playback')
      setState({ ...IDLE_STATE, status: 'error', error: reason })
      observe?.({ kind: 'error', origin, failure: reason })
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
    setAudioSessionMode('capture')
  }
  return ok
}

export function stopMicSession(
  refs: SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
): void {
  refs.active.current = false
  refs.generation.current += 1
  setState(IDLE_STATE)
  refs.session.current?.stop()
  refs.session.current = null

  setAudioSessionMode('playback')
}
