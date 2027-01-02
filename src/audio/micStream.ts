import { watchCaptureVisibility } from '../platform/audioSession'
import { watchPreviews } from './pitchGate'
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

export interface MicRequest {
  readonly controller: AbortController
  hasStream: boolean
  activity?: (state: 'idle' | 'active') => void
}

export function createMicRequest(): MicRequest {
  return { controller: new AbortController(), hasStream: false }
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

function tracksAreLive(tracks: MediaStreamTrack[]): boolean {
  return (
    tracks.length > 0 &&
    tracks.every((track) => track.readyState === 'live' && !track.muted)
  )
}

function watchContextSuspend(context: AudioContext, onDead: () => void): () => void {
  let watching = true
  const onState = (): void => {
    if (context.state === 'running' || isDocumentHidden()) {
      return
    }
    void resumeAudioContext(context).then((ok) => {
      if (watching && !ok && !isDocumentHidden()) {
        onDead()
      }
    })
  }
  context.addEventListener('statechange', onState)
  return () => {
    watching = false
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
  if (!tracksAreLive(stream.getAudioTracks())) {
    return false
  }
  return resumeAudioContext(context)
}

// During route handover a live-but-muted track may feed zeros indefinitely.
// Do not mistake a brief handover, genuine room silence or background for loss.
function watchTrack(track: MediaStreamTrack, lost: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const muted = () => {
    timer ??= setTimeout(() => {
      timer = undefined
      if (track.muted) lost()
    }, 2000)
  }
  track.addEventListener('mute', muted)
  track.addEventListener('unmute', clear)
  track.addEventListener('ended', lost)
  if (track.muted) muted()
  return () => {
    clear()
    track.removeEventListener('mute', muted)
    track.removeEventListener('unmute', clear)
    track.removeEventListener('ended', lost)
  }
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
  const cleanups = stream.getAudioTracks().map((track) => watchTrack(track, notifyLost))
  const unwatch = watchContextSuspend(context, notifyLost)
  const unwatchVisibility = watchCaptureVisibility()
  return () => {
    unwatch()
    unwatchVisibility?.()
    for (const clean of cleanups) clean()
  }
}

interface CaptureResources {
  context?: AudioContext
  source?: MediaStreamAudioSourceNode
  worklet?: AudioWorkletNode
  detachLost?: () => void
  stopPreviews?: () => void
}

// A suspended or failed renderer may never deliver the last audio quantum.
const FINAL_QUANTUM_TIMEOUT_MS = 120

function retireWorklet(port: MessagePort, close: () => void): void {
  const timer = setTimeout(close, FINAL_QUANTUM_TIMEOUT_MS)
  const finish = (): void => {
    clearTimeout(timer)
    close()
  }
  port.onmessage = (event: MessageEvent<unknown>) => {
    if (event.data === 'stopped') finish()
  }
  try {
    port.postMessage('stop')
  } catch {
    finish()
  }
}

function disconnectInput(stream: MediaStream, resources: CaptureResources): void {
  resources.detachLost?.()
  resources.stopPreviews?.()
  const tracks = stream.getTracks()
  for (const track of tracks) track.stop()
  resources.source?.disconnect()
  // A stopped track can remain retained by the stream in Chromium.
  for (const track of tracks) stream.removeTrack(track)
}

function releaseCapture(stream: MediaStream, resources: CaptureResources): void {
  disconnectInput(stream, resources)
  const { context, worklet } = resources
  const close = (): void => {
    if (worklet) {
      worklet.port.onmessage = null
      worklet.port.close()
    }
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined)
    }
  }
  if (!worklet || !context || context.state === 'closed') {
    close()
    return
  }
  if (context.state === 'suspended') {
    if (isDocumentHidden()) {
      close()
      return
    }
    // Only the disconnected processor needs a final quantum to release its graph.
    void context.resume().catch(() => undefined)
  }
  retireWorklet(worklet.port, close)
}

function checkCapture(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Capture cancelled', 'AbortError')
}

async function prepareContext(
  resources: CaptureResources,
  signal: AbortSignal,
): Promise<AudioContext> {
  checkCapture(signal)
  const context = new AudioContext()
  resources.context = context
  if (!(await resumeAudioContext(context))) {
    throw new MicStreamError('unavailable')
  }
  checkCapture(signal)
  await context.audioWorklet.addModule(workletUrl)
  return context
}

function checkStream(context: AudioContext, stream: MediaStream): void {
  if (
    context.state === 'closed' ||
    stream.getAudioTracks().some((track) => track.readyState === 'ended')
  ) {
    throw new MicStreamError('unavailable')
  }
}

function prepareWorklet(
  context: AudioContext,
  resources: CaptureResources,
): AudioWorkletNode {
  const worklet = new AudioWorkletNode(context, 'capture-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
  })
  resources.worklet = worklet
  resources.stopPreviews = watchPreviews((previewMs) => {
    worklet.port.postMessage({ previewMs })
  })
  return worklet
}

export async function startMicSession(
  onWindow: (samples: Float32Array, sampleRate: number, muted?: boolean) => void,
  onStreamLost?: () => void,
  request = createMicRequest(),
): Promise<MicSession> {
  const { signal } = request.controller
  // A StrictMode replay cancels the first start in the same turn.
  await Promise.resolve()
  checkCapture(signal)
  const stream = await openMicStream()
  request.hasStream = true
  const resources: CaptureResources = {}
  let stopped = false
  const stop = (): void => {
    if (stopped) return
    stopped = true
    releaseCapture(stream, resources)
  }
  signal.addEventListener('abort', stop)
  try {
    const context = await prepareContext(resources, signal)
    checkCapture(signal)
    checkStream(context, stream)
    const source = context.createMediaStreamSource(stream)
    resources.source = source
    const worklet = prepareWorklet(context, resources)
    const tracks = stream.getAudioTracks()
    worklet.port.onmessage = ({
      data,
    }: MessageEvent<Float32Array | 'idle' | 'active'>) => {
      if (stopped) return
      if (typeof data === 'string') request.activity?.(data)
      else onWindow(data, context.sampleRate, !tracksAreLive(tracks))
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
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
