import { Capacitor, registerPlugin } from '@capacitor/core'

export type AudioSessionMode = 'playback' | 'capture'

type WebAudioSessionType =
  'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record'

interface LoudspeakerPlugin {
  preferLoudspeaker(): Promise<void>
  releaseLoudspeaker(): Promise<void>
}

let mode: AudioSessionMode = 'playback'
let loudspeaker: LoudspeakerPlugin | null = null

function webTypeFor(next: AudioSessionMode): WebAudioSessionType {
  return next === 'capture' ? 'play-and-record' : 'playback'
}

function applyWebAudioSessionType(): void {
  const session = navigator.audioSession
  if (!session) {
    return
  }
  session.type = webTypeFor(mode)
}

function loudspeakerPlugin(): LoudspeakerPlugin {
  loudspeaker ??= registerPlugin<LoudspeakerPlugin>('AudioSession')
  return loudspeaker
}

async function syncLoudspeaker(endedCapture = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return
  }
  try {
    if (mode === 'capture') {
      await loudspeakerPlugin().preferLoudspeaker()
    } else if (endedCapture && Capacitor.getPlatform() === 'android') {
      await loudspeakerPlugin().releaseLoudspeaker()
    }
  } catch {
    return undefined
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
