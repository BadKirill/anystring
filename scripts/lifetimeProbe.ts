import type { CDPSession, Page } from '@playwright/test'
import type { Checkpoint, LifetimeGap, LifetimeRun } from './lifetimeMetrics.ts'

interface Probe {
  capture: number
  played: number
  playback: WeakSet<BaseAudioContext>
  interrupt: () => void
}

declare global {
  interface Window {
    lifetime: Probe
    sampleLifetimeFrames: (
      startCycle: number | null,
    ) => Pick<LifetimeRun, 'frames' | 'gaps'>
  }
}

// Chromium supplies real Web Audio resources backed by its fake microphone.
// Keep only counters and weak references, never the resources under inspection.
export function installProbe() {
  localStorage.setItem('anystring.v2.analyticsEnabled', '0')
  let hidden = false
  let elapsed = 0
  const now = Date.now.bind(Date)
  Date.now = () => now() + elapsed
  Object.defineProperty(document, 'visibilityState', {
    get: () => (hidden ? 'hidden' : 'visible'),
  })
  window.lifetime = {
    capture: 0,
    played: 0,
    playback: new WeakSet(),
    interrupt() {
      hidden = true
      document.dispatchEvent(new Event('visibilitychange'))
      elapsed += 610000
      hidden = false
      document.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

export function installFrames() {
  const labels = ['Start tuning', 'Stop', 'Chromatic', 'Strings'] as const
  let cycle = 0
  let action: LifetimeGap['action'] = 'ready'
  let intervals: number[] | null = null
  let gaps: LifetimeGap[] = []
  let lastCall = 0
  function click(event: MouseEvent) {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest('button')
    if (button?.classList.contains('string-button')) {
      action = 'preview'
      return
    }
    const label = button?.textContent
    if (label === 'Start tuning' && action === 'Stop') cycle++
    action = labels.find((name) => name === label) ?? action
  }
  document.addEventListener('click', click, true)
  document.addEventListener('visibilitychange', () => {
    action = 'resume'
  })
  let previous = 0
  function animate(time: number) {
    const now = performance.now()
    if (intervals && previous && time > previous) {
      const stampMs = time - previous
      const callbackMs = now - lastCall
      intervals.push(stampMs)
      if (stampMs > 50 || callbackMs > 50)
        gaps.push({ cycle, action, stampMs, callbackMs })
    }
    lastCall = now
    previous = time
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
  window.sampleLifetimeFrames = (startCycle) => {
    const batch = { frames: intervals ?? [], gaps }
    cycle = startCycle ?? 0
    action = 'ready'
    gaps = []
    intervals = startCycle === null ? null : []
    previous = 0
    return batch
  }
}

export function countAudio() {
  window.AudioContext = new Proxy(window.AudioContext, {
    construct(target, args: ConstructorParameters<typeof AudioContext>) {
      const context = new target(...args)
      const connect = context.createMediaStreamSource.bind(context)
      context.createMediaStreamSource = (stream) => {
        const source = connect(stream)
        window.lifetime.capture++
        return source
      }
      const create = context.createBufferSource.bind(context)
      context.createBufferSource = () => {
        const source = create()
        const start = source.start.bind(source)
        source.start = (...params) => {
          start(...params)
          window.lifetime.playback.add(context)
          window.lifetime.played++
        }
        return source
      }
      return context
    },
  })
}

async function retained(cdp: CDPSession, type: string) {
  const objectGroup = 'audio-probe'
  try {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: type + '.prototype',
      objectGroup,
    })
    if (!result.objectId) throw new Error('Missing ' + type)
    const { objects } = await cdp.send('Runtime.queryObjects', {
      prototypeObjectId: result.objectId,
      objectGroup,
    })
    if (!objects.objectId) throw new Error('Cannot count ' + type)
    const counts = await cdp.send('Runtime.callFunctionOn', {
      objectId: objects.objectId,
      functionDeclaration: `function() {
        const open = this.filter(x=>x instanceof AudioContext && x.state !== 'closed')
        const playback = open.filter(x=>window.lifetime.playback.has(x))
        return {count:this.length, capture:open.length-playback.length, playback:playback.length,
          live:this.filter(x=>x instanceof MediaStreamTrack && x.readyState==='live').length}
      }`,
      returnByValue: true,
    })
    if (counts.exceptionDetails) throw new Error('Cannot inspect ' + type)
    return counts.result.value as {
      count: number
      capture: number
      playback: number
      live: number
    }
  } finally {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup })
  }
}

export async function checkpoint(
  page: Page,
  cdp: CDPSession,
  cycle: number,
): Promise<Checkpoint> {
  // Stop does not own the preview. Interrupt again while stopped to observe its
  // actual release policy without explicitly resetting anything in the app.
  await page.evaluate(() => {
    window.lifetime.interrupt()
  })
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(150)
    await cdp.send('HeapProfiler.collectGarbage')
  }
  const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
  const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters')
  const contexts = await retained(cdp, 'AudioContext')
  const tracks = await retained(cdp, 'MediaStreamTrack')
  return {
    cycle,
    heapBytes: usedSize,
    backingBytes: backingStorageSize,
    nodes,
    listeners: jsEventListeners,
    liveTracks: tracks.live,
    workers: page.workers().length,
    openCapture: contexts.capture,
    openPlayback: contexts.playback,
    AudioContext: contexts.count,
    MediaStreamTrack: tracks.count,
    AudioWorkletNode: (await retained(cdp, 'AudioWorkletNode')).count,
    AudioBuffer: (await retained(cdp, 'AudioBuffer')).count,
    MessagePort: (await retained(cdp, 'MessagePort')).count,
    Worker: (await retained(cdp, 'Worker')).count,
  }
}
