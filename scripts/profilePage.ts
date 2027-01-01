// Included only in the disposable profiling build.
import { profileStats, summarizeGaps, type FrameGap } from './deviceProfile'

declare const PROFILE_ROUNDS: number
declare const PROFILE_RUN: string
const gaps: number[] = []
const dom: (number | null)[] = []
const painted: (number | null)[] = []
const callbacks: number[] = []
const trips: number[] = []

// The window callback only times dispatch once detection is in a worker.
function timeWorker() {
  if (typeof Worker === 'undefined') return
  window.Worker = class extends Worker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      if (options?.name !== 'anystring-pitch') return
      const pending: number[] = []
      this.postMessage = (
        data: unknown,
        options?: Transferable[] | StructuredSerializeOptions,
      ) => {
        pending.push(performance.now())
        super.postMessage(
          data,
          Array.isArray(options) ? options : (options?.transfer ?? []),
        )
      }
      this.addEventListener('message', () => {
        const start = pending.shift()
        if (start !== undefined) trips.push(performance.now() - start)
      })
    }
  }
}
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
let invalid = false

function watchTasks() {
  const tasks: PerformanceEntry[] = []
  if (
    typeof PerformanceObserver === 'undefined' ||
    !PerformanceObserver.supportedEntryTypes.includes('longtask')
  )
    return () => null
  const monitor = new PerformanceObserver((list) => {
    tasks.push(...list.getEntries())
  })
  monitor.observe({ type: 'longtask' })
  return () => {
    tasks.push(...monitor.takeRecords())
    monitor.disconnect()
    return tasks
  }
}

function frames() {
  const stopTasks = watchTasks()
  const slow: FrameGap[] = []
  let lastStamp: number | null = null
  let last = performance.now()
  let frame: number
  const tick = (stamp: number) => {
    const now = performance.now()
    gaps.push(now - last)
    if (now - last > 50)
      slow.push({
        start: last,
        end: now,
        stampDelta: lastStamp === null ? null : stamp - lastStamp,
      })
    lastStamp = stamp
    last = now
    frame = requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', () => {
    invalid = true
  })
  frame = requestAnimationFrame(tick)
  return () => {
    cancelAnimationFrame(frame)
    return summarizeGaps(slow, stopTasks())
  }
}

// Measure synchronous processing of delivered worklet windows. Scheduling,
// React commits and the rest of the renderer are outside this interval.
function timeWindows() {
  const descriptor = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')
  if (!descriptor?.set) return
  window.AudioWorkletNode = class extends AudioWorkletNode {
    constructor(
      context: BaseAudioContext,
      name: string,
      options?: AudioWorkletNodeOptions,
    ) {
      super(context, name, options)
      Object.defineProperty(this.port, 'onmessage', {
        get() {
          return descriptor?.get?.call(this) as unknown
        },
        set(handler: ((event: MessageEvent) => void) | null) {
          if (!handler) {
            descriptor?.set?.call(this, null)
            return
          }
          descriptor?.set?.call(this, (event: MessageEvent) => {
            const start = performance.now()
            handler(event)
            callbacks.push(performance.now() - start)
          })
        },
      })
    }
  }
}

async function play(
  ctx: AudioContext,
  mic: MediaStreamAudioDestinationNode,
  buffer: AudioBuffer,
  label: string,
) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(mic)
  const matches = () => document.querySelector('.hint')?.textContent?.includes(label)
  const start = performance.now()
  let arrived: number | null = null
  let rendered: number | null = null
  const observer = new MutationObserver(() => {
    if (arrived !== null || !matches()) return
    arrived = Math.round(performance.now() - start)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (matches()) rendered = Math.round(performance.now() - start)
      }),
    )
  })
  if (!matches())
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    })
  source.start()
  await sleep(1600)
  observer.disconnect()
  source.disconnect()
  dom.push(arrived)
  painted.push(rendered)
}

function publish(result: object) {
  const json = JSON.stringify({ run: PROFILE_RUN, ...result })
  document.documentElement.dataset.profile = json
  console.log('ANYSTRING_PROFILE ' + json)
}

async function exercise(
  ctx: AudioContext,
  mic: MediaStreamAudioDestinationNode,
  buffers: AudioBuffer[],
) {
  await sleep(1500)
  if (document.hidden || ctx.state !== 'running')
    throw new Error('Audio context or view is inactive')
  const finishFrames = frames()
  callbacks.length = 0
  trips.length = 0
  const start = performance.now()
  for (let i = 0; i < PROFILE_ROUNDS; i += 1) {
    const index = i % 2
    await play(ctx, mic, buffers[index], index === 0 ? '(E2)' : '(A2)')
  }
  const elapsedMs = Math.round(performance.now() - start)
  publish({
    invalid,
    elapsedMs,
    rate: ctx.sampleRate,
    domMs: profileStats(dom),
    twoFramesMs: profileStats(painted),
    frameMs: profileStats(gaps),
    over50ms: gaps.filter((ms) => ms > 50).length,
    gapTiming: finishFrames(),
    handlerMs: profileStats(callbacks),
    workerRoundTripMs: profileStats(trips),
    handlerWallPercent: (100 * callbacks.reduce((a, b) => a + b, 0)) / elapsedMs,
  })
  await ctx.close()
}

async function fixtureStream() {
  const ctx = new AudioContext()
  if (ctx.state === 'suspended') {
    document.addEventListener(
      'click',
      () => {
        void ctx.resume()
      },
      { once: true },
    )
    document.documentElement.dataset.activate = 'ready'
  }
  const mic = ctx.createMediaStreamDestination()
  try {
    const buffers = await Promise.all(
      ['e', 'a'].map(async (name) => {
        const file = await fetch('./profile-' + name + '.wav')
        return ctx.decodeAudioData(await file.arrayBuffer())
      }),
    )
    void exercise(ctx, mic, buffers).catch((err: unknown) => {
      publish({ invalid: true, reason: String(err) })
      void ctx.close()
    })
    return mic.stream
  } catch (err) {
    publish({ invalid: true, reason: 'Failed to decode profile fixtures' })
    await ctx.close()
    throw err
  }
}

localStorage.setItem('anystring.v2.analyticsEnabled', '0')
localStorage.setItem(
  'anystring.v2.preferences',
  JSON.stringify({ locale: 'en', hapticOnTune: false }),
)
Object.defineProperty(navigator, 'mediaDevices', {
  value: { getUserMedia: fixtureStream },
})
timeWorker()
timeWindows()
