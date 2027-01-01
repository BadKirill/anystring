import type { Dispatch, SetStateAction } from 'react'
import { isPitchDetectionSuppressed, pitchGateRevision } from './pitchGate'
import { clearPublishedPitch, type PitchState } from './pitchState'
import { createPitchStep, type PitchResult, type PitchWindow } from './pitchStep'

type Publish = (result: PitchResult) => void
interface Channel {
  send: (input: PitchWindow) => void
  close: () => void
}

function openWorker(): Worker | null {
  try {
    return new Worker(new URL('./pitchWorker.ts', import.meta.url), {
      type: 'module',
      name: 'anystring-pitch',
    })
  } catch {
    return null
  }
}

// Retain at most four unacknowledged windows so even a CSP failure or a
// stalled worker can recover without an ever-growing queue of microphone data.
function createChannel(publish: Publish): Channel {
  const pending: PitchWindow[] = []
  const local = createPitchStep()
  let worker = openWorker()
  let timer: number | undefined
  const close = () => {
    window.clearTimeout(timer)
    worker?.terminate()
    worker = null
  }
  const recover = () => {
    close()
    for (const input of pending.splice(0)) publish(local(input))
  }
  if (worker) {
    worker.onerror = recover
    worker.onmessageerror = recover
    worker.onmessage = (event: MessageEvent<PitchResult>) => {
      if (!worker) return
      pending.shift()
      window.clearTimeout(timer)
      if (pending.length) timer = window.setTimeout(recover, 500)
      publish(event.data)
    }
  }
  const send = (input: PitchWindow) => {
    if (!worker) {
      publish(local(input))
      return
    }
    pending.push(input)
    if (pending.length > 4) {
      recover()
      return
    }
    if (pending.length === 1) timer = window.setTimeout(recover, 500)
    try {
      worker.postMessage(input)
    } catch {
      recover()
    }
  }
  return { send, close }
}

export function createPitchProcessor(setState: Dispatch<SetStateAction<PitchState>>) {
  let channel: Channel | undefined
  let stopped = false
  let revision = pitchGateRevision()
  function publish(result: PitchResult) {
    if (!result) return
    setState((prev) => {
      if (result.frequency === null) return clearPublishedPitch(prev, result.advice)
      return { ...prev, ...result, readingId: (prev.readingId ?? 0) + 1 }
    })
  }
  const push = (samples: Float32Array, rate: number) => {
    if (stopped) return
    const current = pitchGateRevision()
    if (current !== revision || isPitchDetectionSuppressed()) {
      revision = current
      channel?.close()
      channel = undefined
      publish({ frequency: null, clarity: null })
      if (isPitchDetectionSuppressed()) return
    }
    channel ??= createChannel((result) => {
      if (!stopped && current === pitchGateRevision()) publish(result)
    })
    channel.send({ samples, rate })
  }
  return {
    push,
    stop() {
      stopped = true
      channel?.close()
      channel = undefined
    },
  }
}
