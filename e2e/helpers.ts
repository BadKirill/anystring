import type { Page } from '@playwright/test'

declare global {
  interface Window {
    __setTestToneHz?: (hz: number) => void
    __referenceTonePlayCount?: number
    __simulateBackground?: (hiddenMs: number) => Promise<void>
  }
}

export async function stubMicrophone(
  page: Page,
  initialHz: number,
  gain = 1,
): Promise<void> {
  await page.addInitScript(
    ({ hz, level }) => {
      let currentHz = hz
      navigator.mediaDevices.getUserMedia = () => {
        const ctx = new AudioContext()
        const destination = ctx.createMediaStreamDestination()

        const output = ctx.createGain()
        output.gain.value = level
        output.connect(destination)
        const fundamental = ctx.createOscillator()
        fundamental.frequency.value = currentHz
        fundamental.connect(output)

        const second = ctx.createOscillator()
        second.frequency.value = currentHz * 2
        const secondGain = ctx.createGain()
        secondGain.gain.value = 0.45
        second.connect(secondGain)
        secondGain.connect(output)

        window.__setTestToneHz = (nextHz: number) => {
          currentHz = nextHz
          const now = ctx.currentTime
          fundamental.frequency.setValueAtTime(nextHz, now)
          second.frequency.setValueAtTime(nextHz * 2, now)
        }

        fundamental.start()
        second.start()
        return Promise.resolve(destination.stream)
      }
    },
    { hz: initialHz, level: gain },
  )
}

export async function setTestTone(page: Page, hz: number): Promise<void> {
  await page.evaluate((nextHz: number) => {
    if (!window.__setTestToneHz) {
      throw new Error('Microphone stub is not active')
    }
    window.__setTestToneHz(nextHz)
  }, hz)
}

export async function stubMicrophoneDenied(page: Page): Promise<void> {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
  })
}

export async function stubMicrophoneMissing(page: Page): Promise<void> {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Requested device not found', 'NotFoundError'))
  })
}

export async function stubMicrophoneUnavailable(page: Page): Promise<void> {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Could not start audio source', 'AbortError'))
  })
}

export async function spyReferenceTone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__referenceTonePlayCount = 0
    const proto = AudioBufferSourceNode.prototype

    // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied via call.bind
    const originalStart = Function.prototype.call.bind(proto.start) as (
      thisArg: AudioBufferSourceNode,
      when?: number,
      offset?: number,
      duration?: number,
    ) => void
    proto.start = function startPatched(
      this: AudioBufferSourceNode,
      when?: number,
      offset?: number,
      duration?: number,
    ): void {
      window.__referenceTonePlayCount = (window.__referenceTonePlayCount ?? 0) + 1
      originalStart(this, when, offset, duration)
    }
  })
}

export async function referenceTonePlayCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__referenceTonePlayCount ?? 0)
}

export async function stubLongBackground(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const live: AudioContext[] = []
    const dead = new WeakSet<AudioContext>()
    let clockOffsetMs = 0
    let hidden = false

    const realNow = Date.now.bind(Date)
    Date.now = () => realNow() + clockOffsetMs

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    })

    const BaseAudioContext = window.AudioContext
    const proto = BaseAudioContext.prototype
    /* eslint-disable @typescript-eslint/unbound-method -- re-applied via call.bind */
    const originalResume = Function.prototype.call.bind(proto.resume) as (
      thisArg: AudioContext,
    ) => Promise<void>
    const originalSuspend = Function.prototype.call.bind(proto.suspend) as (
      thisArg: AudioContext,
    ) => Promise<void>
    /* eslint-enable @typescript-eslint/unbound-method */

    proto.resume = function resumePatched(this: AudioContext): Promise<void> {
      if (dead.has(this)) {
        return new Promise<void>(() => undefined)
      }
      return originalResume(this)
    }

    window.AudioContext = class TrackedAudioContext extends BaseAudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        live.push(this)
      }
    }

    const setHidden = (next: boolean) => {
      hidden = next
      document.dispatchEvent(new Event('visibilitychange'))
    }

    window.__simulateBackground = async (hiddenMs: number) => {
      setHidden(true)
      for (const context of live.splice(0)) {
        dead.add(context)
        if (context.state !== 'closed') {
          await originalSuspend(context)
        }
      }
      clockOffsetMs += hiddenMs
      setHidden(false)
    }
  })
}

export async function simulateBackground(page: Page, hiddenMs: number): Promise<void> {
  await page.evaluate(async (ms: number) => {
    if (!window.__simulateBackground) {
      throw new Error('Background stub is not active')
    }
    await window.__simulateBackground(ms)
  }, hiddenMs)
}

export async function simulateAppResume(page: Page): Promise<void> {
  await page.evaluate(() => {
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    setVisibility('hidden')
    setVisibility('visible')
  })
}

export const APP_URL = '/app/'

export const EIGHT_STRING_TUNING = {
  id: 'custom-eight',
  name: 'Eight',
  instrument: 'guitar',
  strings: [
    { pitch: { note: 'F#', octave: 1 } },
    { pitch: { note: 'B', octave: 1 } },
    { pitch: { note: 'E', octave: 2 } },
    { pitch: { note: 'A', octave: 2 } },
    { pitch: { note: 'D', octave: 3 } },
    { pitch: { note: 'G', octave: 3 } },
    { pitch: { note: 'B', octave: 3 } },
    { pitch: { note: 'E', octave: 4 } },
  ],
}

export async function seedActiveTuning(
  page: Page,
  tuning: typeof EIGHT_STRING_TUNING,
): Promise<void> {
  await page.addInitScript((value) => {
    const json = JSON.stringify(value)
    localStorage.setItem('anystring.v2.activeTuning', json)
    sessionStorage.setItem('anystring.v2.activeTuning.session', json)
  }, tuning)
}

export async function clearTuningStorage(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
}

export async function blockCustomTuningListWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shouldBlock = (key: string) =>
      key.includes('customTunings') && !key.includes('activeTuning')

    for (const storage of [localStorage, sessionStorage]) {
      const originalSetItem = storage.setItem.bind(storage)
      storage.setItem = (key: string, value: string) => {
        if (shouldBlock(key)) {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
        }
        originalSetItem(key, value)
      }
    }
  })
}
