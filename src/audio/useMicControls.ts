import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'

import { preferenceSnapshot } from '../storage/preferencesStore'
import { createCaptureHealth } from './captureHealth'
import { onAppResume } from './appResume'
import { STALE_BACKGROUND_MS } from './audioContextResume'
import {
  beginMicSession,
  resumeMicSession,
  stopMicSession,
  type MicGeneration,
  type SessionRefs,
} from './micSessionControl'
import { createPitchProcessor } from './pitchProcessor'
import type { MicSession } from './micStream'
import { shouldAutoStart } from './autoStart'
import type { CaptureOrigin, MicObserver, PitchState, PitchStatus } from './pitchState'

function useFoldResume(activeRef: RefObject<boolean>, getRefs: () => SessionRefs): void {
  useEffect(() => {
    const onResize = (): void => {
      if (!activeRef.current) {
        return
      }
      void resumeMicSession(getRefs())
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
    }
  }, [activeRef, getRefs])
}

function useMicResume(
  activeRef: RefObject<boolean>,
  getRefs: () => SessionRefs,
  restartRef: RefObject<() => void>,
  observe?: MicObserver,
): void {
  useEffect(() => {
    return onAppResume(({ hiddenMs }) => {
      if (!activeRef.current) {
        return
      }
      const refs = getRefs()
      const generation = refs.generation.current
      // The permission prompt itself may have hidden the document.
      if (hiddenMs >= STALE_BACKGROUND_MS) {
        if (refs.session.current || generation?.hasStream) {
          restartRef.current()
          return
        }
      }
      if (!refs.session.current) {
        refs.health?.resume()
        return
      }
      void resumeMicSession(refs).then((ok) => {
        if (document.visibilityState === 'hidden') return
        if (ok) {
          observe?.({ kind: 'listening', origin: 'resume' })
        } else if (activeRef.current && refs.generation.current === generation) {
          restartRef.current()
        }
      })
    })
  }, [activeRef, getRefs, restartRef, observe])
}

function useAutoStart(
  status: PitchStatus,
  stoppedByUser: RefObject<boolean>,
  start: (origin: CaptureOrigin) => void,
): void {
  useEffect(() => {
    if (shouldAutoStart({ status, stoppedByUser: stoppedByUser.current })) {
      start('auto')
    }
  }, [status, start, stoppedByUser])
}

function useRestart(
  getRefs: () => SessionRefs,
  setState: Dispatch<SetStateAction<PitchState>>,
  restartRef: RefObject<() => void>,
  observe?: MicObserver,
): (origin?: CaptureOrigin) => void {
  return useCallback(
    (origin: CaptureOrigin = 'restart') => {
      const refs = getRefs()
      const processor = createPitchProcessor(
        setState,
        observe,
        () => preferenceSnapshot().concertPitchHz,
      )
      beginMicSession(
        refs,
        setState,
        processor.pushOwned,
        () => {
          restartRef.current()
        },
        observe,
        origin,
      )
      refs.generation.current?.controller.signal.addEventListener(
        'abort',
        () => {
          processor.stop()
        },
        { once: true },
      )
    },
    [getRefs, setState, restartRef, observe],
  )
}

function useSessionRefs(
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
) {
  const sessionRef = useRef<MicSession | null>(null)
  const activeRef = useRef(false)
  const generationRef = useRef<MicGeneration>(null)
  const health = useMemo(
    () => createCaptureHealth(setState, observe),
    [setState, observe],
  )
  const getRefs = useCallback(
    () => ({ active: activeRef, session: sessionRef, generation: generationRef, health }),
    [health],
  )

  return { getRefs, activeRef }
}

export function useMicControls(
  setState: Dispatch<SetStateAction<PitchState>>,
  status: PitchStatus,
  observe?: MicObserver,
): {
  start: () => void
  stop: () => void
} {
  const { getRefs, activeRef } = useSessionRefs(setState, observe)
  const stoppedByUserRef = useRef(false)
  const restartRef = useRef<() => void>(() => undefined)

  const restart = useRestart(getRefs, setState, restartRef, observe)
  useEffect(() => {
    restartRef.current = restart
  }, [restart])

  const release = useCallback(() => {
    stopMicSession(getRefs(), setState)
  }, [getRefs, setState])

  const stop = useCallback(() => {
    stoppedByUserRef.current = true
    release()
    observe?.({ kind: 'stop' })
  }, [release, observe])

  const start = useCallback(
    (origin: CaptureOrigin) => {
      if (status === 'starting' || status === 'listening') {
        return
      }
      activeRef.current = true
      restart(origin)
    },
    [restart, status, activeRef],
  )

  useAutoStart(status, stoppedByUserRef, start)

  useMicResume(activeRef, getRefs, restartRef, observe)
  useFoldResume(activeRef, getRefs)

  // Unmount is not a user Stop. StrictMode replays effects, and marking
  // stoppedByUser here would leave the replayed open silent.
  useEffect(() => release, [release])

  return {
    start: useCallback(() => {
      start('user')
    }, [start]),
    stop,
  }
}
