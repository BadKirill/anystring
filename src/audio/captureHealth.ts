import type { Dispatch, SetStateAction } from 'react'
import { isPitchDetectionSuppressed } from './pitchGate'
import type { CaptureOrigin, MicObserver, PitchState } from './pitchState'

type Loss = 'capture-stall' | 'capture-interruption'
const STALL_MS = 2000
const RETRY_OPEN_MS = 5000
const CLIPPED_HOPS = 3

// The second half contains the new hop. Count neighbouring samples at the
// same rail so isolated peaks of a clean, full-scale tone do not qualify.
function clipped(samples: Float32Array): boolean {
  const start = samples.length >>> 1
  const minimum = (samples.length - start) * 0.01
  let previous = 0
  let pairs = 0
  for (let i = start; i < samples.length; i++) {
    const sample = samples[i] ?? 0
    const magnitude = Math.abs(sample)
    const rail = magnitude >= 0.99995 && magnitude <= 1 ? Math.sign(sample) : 0
    if (rail && previous === rail && ++pairs >= minimum) return true
    previous = rail
  }
  return false
}

// Only the deadline changes on a normal hop. One timer per live graph.
function watch(delay: number, expired: () => void) {
  let timer: number | undefined
  let deadline = 0
  const pulse = () => {
    deadline = performance.now() + delay
  }
  const pause = () => {
    window.clearTimeout(timer)
    timer = undefined
  }
  const check = () => {
    if (document.visibilityState === 'hidden') {
      pause()
      return
    }
    const remaining = deadline - performance.now()
    if (remaining <= 0) expired()
    else timer = window.setTimeout(check, Math.ceil(remaining))
  }
  const resume = () => {
    if (timer !== undefined || document.visibilityState === 'hidden') return
    pulse()
    timer = window.setTimeout(check, delay)
  }
  const visibility = () => {
    if (document.visibilityState === 'hidden') pause()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', pause)
  resume()
  return {
    pulse,
    resume,
    active: () => timer !== undefined,
    stop() {
      pause()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pause)
    },
  }
}

function clippingHint(
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
) {
  let count = 0
  let last = 0
  let warned = false
  return (samples?: Float32Array) => {
    const now = performance.now()
    const showing = count >= CLIPPED_HOPS
    if (now - last > 250) count = 0
    last = now
    count = samples && !isPitchDetectionSuppressed() && clipped(samples) ? count + 1 : 0
    const show = count >= CLIPPED_HOPS
    if (showing === show) return
    setState((prev) => ({ ...prev, issue: show ? 'clipping' : undefined }))
    if (show && !warned) {
      warned = true
      observe?.({
        kind: 'health',
        report: { action: 'capture-clipping', result: 'hint' },
      })
    }
  }
}

function recovery(observe?: MicObserver) {
  let used = false
  let pending: Loss | undefined
  return {
    pending: () => pending !== undefined,
    finish(result: 'failed' | 'recovered') {
      if (pending) observe?.({ kind: 'health', report: { action: pending, result } })
      pending = undefined
    },
    handler(action: Loss, restart: () => void, fail: () => void) {
      return () => {
        pending ??= action
        if (used) {
          fail()
          return
        }
        used = true
        observe?.({ kind: 'health', report: { action, result: 'retrying' } })
        restart()
      }
    },
  }
}

export function createCaptureHealth(
  setState: Dispatch<SetStateAction<PitchState>>,
  observe?: MicObserver,
) {
  let timer: ReturnType<typeof watch> | undefined
  let hint = clippingHint(setState, observe)
  let retry = recovery(observe)
  const stop = () => {
    timer?.stop()
    timer = undefined
  }
  const failed = () => {
    stop()
    retry.finish('failed')
  }
  function open(origin: CaptureOrigin, restart: () => void, exhausted: () => void) {
    stop()
    hint = clippingHint(setState, observe)
    if (origin !== 'restart') retry = recovery(observe)
    const fail = () => {
      failed()
      exhausted()
    }
    if (retry.pending()) timer = watch(RETRY_OPEN_MS, fail)
    return {
      lost: retry.handler('capture-interruption', restart, fail),
      listening() {
        stop()
        timer = watch(STALL_MS, retry.handler('capture-stall', restart, fail))
      },
    }
  }
  return {
    open,
    stop,
    failed,
    resume() {
      if (!timer?.active()) hint()
      timer?.resume()
    },
    window(samples: Float32Array, muted: boolean) {
      if (!timer?.active() || document.visibilityState === 'hidden') return
      timer.pulse()
      if (!muted) retry.finish('recovered')
      hint(samples)
    },
  }
}
