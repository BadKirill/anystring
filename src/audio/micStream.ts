import workletUrl from './capture-processor.ts?worker&url'
import { resumeAudioContext } from './audioContextResume'

export type MicError = 'permission-denied' | 'no-microphone' | 'unavailable'

export class MicStreamError extends Error {
  readonly reason: MicError

  readonly issue?: 'busy'

  constructor(reason: MicError, issue?: 'busy') {
    super(`Microphone unavailable: ${reason}`)
    this.name = 'MicStreamError'
    this.reason = reason
    this.issue = issue
  }
}

export interface MicSession {
  readonly sampleRate: number

  resume(): Promise<boolean>
  stop(): void
}

function toMicError(error: unknown): MicStreamError {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return new MicStreamError('permission-denied')
    }
    if (error.name === 'NotReadableError')
      return new MicStreamError('unavailable', 'busy')
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return new MicStreamError('no-microphone')
    }
  }
  return new MicStreamError('unavailable')
}

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function tracksAreLive(stream: MediaStream): boolean {
  const tracks = stream.getAudioTracks()
  return (
    tracks.length > 0 &&
    tracks.every((track) => track.readyState === 'live' && !track.muted)
  )
}

function watchContextSuspend(context: AudioContext, onDead: () => void): () => void {
  const onState = (): void => {
    if (context.state !== 'suspended' || isDocumentHidden()) {
      return
    }
    void resumeAudioContext(context).then((ok) => {
      if (!ok && !isDocumentHidden()) {
        onDead()
      }
    })
  }
  context.addEventListener('statechange', onState)
  return () => {
    context.removeEventListener('statechange', onState)
  }
}

async function openMicStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
  } catch (error) {
    throw toMicError(error)
  }
}

async function resumeSession(
  stream: MediaStream,
  context: AudioContext,
): Promise<boolean> {
  if (!tracksAreLive(stream)) {
    return false
  }
  return resumeAudioContext(context)
}

function attachLostHandlers(
  stream: MediaStream,
  context: AudioContext,
  onStreamLost?: () => void,
): () => void {
  const notifyLost = (): void => {
    if (!isDocumentHidden()) {
      onStreamLost?.()
    }
  }
  for (const track of stream.getAudioTracks()) {
    track.addEventListener('ended', notifyLost)
  }
  const unwatch = watchContextSuspend(context, notifyLost)
  return () => {
    unwatch()
    for (const track of stream.getAudioTracks()) {
      track.removeEventListener('ended', notifyLost)
    }
  }
}

interface CaptureResources {
  context?: AudioContext
  source?: MediaStreamAudioSourceNode
  worklet?: AudioWorkletNode
  detachLost?: () => void
}

function releaseCapture(stream: MediaStream, resources: CaptureResources): void {
  stream.getTracks().forEach((track) => {
    track.stop()
  })
  resources.detachLost?.()
  if (resources.worklet) {
    resources.worklet.port.onmessage = null
  }
  resources.source?.disconnect()
  if (resources.context && resources.context.state !== 'closed') {
    void resources.context.close().catch(() => undefined)
  }
}

export async function startMicSession(
  onWindow: (samples: Float32Array, sampleRate: number) => void,
  onStreamLost?: () => void,
): Promise<MicSession> {
  const stream = await openMicStream()
  const resources: CaptureResources = {}
  let stopped = false
  const stop = (): void => {
    if (stopped) return
    stopped = true
    releaseCapture(stream, resources)
  }
  try {
    const context = new AudioContext()
    resources.context = context
    if (!(await resumeAudioContext(context))) {
      throw new MicStreamError('unavailable')
    }
    await context.audioWorklet.addModule(workletUrl)
    const source = context.createMediaStreamSource(stream)
    resources.source = source
    const worklet = new AudioWorkletNode(context, 'capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
    })
    resources.worklet = worklet
    worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!stopped) onWindow(event.data, context.sampleRate)
    }
    source.connect(worklet)
    resources.detachLost = attachLostHandlers(stream, context, onStreamLost)
    return {
      sampleRate: context.sampleRate,
      resume: () => (stopped ? Promise.resolve(false) : resumeSession(stream, context)),
      stop,
    }
  } catch (error) {
    stop()
    throw error
  }
}
