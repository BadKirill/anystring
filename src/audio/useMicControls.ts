import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'

import { onAppResume } from './appResume'
import { STALE_BACKGROUND_MS } from './audioContextResume'
import {
  beginMicSession,
  resumeMicSession,
  stopMicSession,
  type MicGeneration,
  type SessionRefs,
} from './micSessionControl'
import { createMicWindowHandler } from './micWindowHandler'
import type { MicSession } from './micStream'
import { shouldAutoStart } from './autoStart'
import type { CaptureOrigin, MicObserver, PitchState, PitchStatus } from './pitchState'

function buildRefs(
  active: RefObject<boolean>,
  session: RefObject<MicSession | null>,
  generation: RefObject<MicGeneration>,
): SessionRefs {
  return { active, session, generation }
}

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
        if (refs.session.current || generation?.hasStream) restartRef.current()
        return
      }
      if (!refs.session.current) return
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
      const handleWindow = createMicWindowHandler(
        () => refs.active.current,
        [],
        setState,
        observe,
      )
      beginMicSession(
        refs,
        setState,
        handleWindow,
        () => {
          restartRef.current()
        },
        observe,
        origin,
      )
    },
    [getRefs, setState, restartRef, observe],
  )
}

export function useMicControls(
  setState: Dispatch<SetStateAction<PitchState>>,
  status: PitchStatus,
  observe?: MicObserver,
): {
  start: () => void
  stop: () => void
} {
  const sessionRef = useRef<MicSession | null>(null)
  const activeRef = useRef(false)
  const generationRef = useRef<MicGeneration>(null)
  const stoppedByUserRef = useRef(false)
  const restartRef = useRef<() => void>(() => undefined)

  const getRefs = useCallback(() => buildRefs(activeRef, sessionRef, generationRef), [])

  const restart = useRestart(getRefs, setState, restartRef, observe)
  useEffect(() => {
    restartRef.current = restart
  }, [restart])

  const stop = useCallback(() => {
    stoppedByUserRef.current = true
    stopMicSession(getRefs(), setState)
    observe?.({ kind: 'stop' })
  }, [getRefs, setState, observe])

  const start = useCallback(
    (origin: CaptureOrigin) => {
      if (status === 'starting' || status === 'listening') {
        return
      }
      activeRef.current = true
      restart(origin)
    },
    [restart, status],
  )

  useAutoStart(status, stoppedByUserRef, start)

  useMicResume(activeRef, getRefs, restartRef, observe)
  useFoldResume(activeRef, getRefs)

  // Unmount is not a user Stop. StrictMode replays effects, and marking
  // stoppedByUser here would leave the replayed open silent.
  useEffect(() => {
    return () => {
      stopMicSession(getRefs(), setState)
    }
  }, [getRefs, setState])

  return {
    start: useCallback(() => {
      start('user')
    }, [start]),
    stop,
  }
}
