import { Capacitor, registerPlugin } from '@capacitor/core'

export type AudioSessionMode = 'playback' | 'capture'

type WebAudioSessionType =
  'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record'

interface LoudspeakerPlugin {
  preferLoudspeaker(): Promise<void>
  releaseLoudspeaker(): Promise<void>
  setCaptureSuspended(options: { suspended: boolean }): Promise<void>
}

// The bridge can lose a reply if the WebView is suspended during a route change.
const ROUTE_TIMEOUT_MS = 500

let mode: AudioSessionMode = 'playback'
let loudspeaker: LoudspeakerPlugin | null = null

function webTypeFor(next: AudioSessionMode): WebAudioSessionType {
  return next === 'capture' ? 'play-and-record' : 'playback'
}

function applyWebAudioSessionType(): void {
  try {
    const session = navigator.audioSession
    if (session) session.type = webTypeFor(mode)
  } catch {
    // An interrupted WebKit session must not block native routing or mic teardown.
  }
}

function loudspeakerPlugin(): LoudspeakerPlugin {
  loudspeaker ??= registerPlugin<LoudspeakerPlugin>('AudioSession')
  return loudspeaker
}

async function syncLoudspeaker(endedCapture = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (mode === 'capture') {
      await Promise.race([
        loudspeakerPlugin().preferLoudspeaker(),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, ROUTE_TIMEOUT_MS)
        }),
      ])
    } else if (endedCapture) {
      await loudspeakerPlugin().releaseLoudspeaker()
    }
  } catch {
    // An older shell or an unavailable route still permits best-effort playback.
  } finally {
    clearTimeout(timer)
  }
}

export function setAudioSessionMode(next: AudioSessionMode): void {
  const endedCapture = mode === 'capture' && next === 'playback'
  mode = next
  applyWebAudioSessionType()
  void syncLoudspeaker(endedCapture)
}

export async function reassertAudioSession(): Promise<void> {
  applyWebAudioSessionType()
  await syncLoudspeaker()
}

// WebKit may restore a 'running' AudioContext with a frozen audio clock.
// Explicitly pairing suspension and release lets WebKit resume its own graph.
export function watchCaptureVisibility(): (() => void) | undefined {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios') return undefined
  let held = false
  const sync = (suspended: boolean) => {
    if (held === suspended) return
    held = suspended
    // Older shells keep their normal context resume and stall recovery.
    void loudspeakerPlugin()
      .setCaptureSuspended({ suspended })
      .catch(() => undefined)
  }
  const update = () => {
    sync(document.visibilityState === 'hidden')
  }
  document.addEventListener('visibilitychange', update, true)
  update()
  return () => {
    document.removeEventListener('visibilitychange', update, true)
    sync(false)
  }
}
