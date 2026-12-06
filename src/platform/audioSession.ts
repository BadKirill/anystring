import { Capacitor, registerPlugin } from '@capacitor/core'

export type AudioSessionMode = 'playback' | 'capture'

type WebAudioSessionType =
  'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record'

interface LoudspeakerPlugin {
  preferLoudspeaker(): Promise<void>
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

async function preferLoudspeaker(): Promise<void> {
  if (mode !== 'capture' || !Capacitor.isNativePlatform()) {
    return
  }
  try {
    await loudspeakerPlugin().preferLoudspeaker()
  } catch {
    return undefined
  }
}

export function setAudioSessionMode(next: AudioSessionMode): void {
  mode = next
  applyWebAudioSessionType()
  void preferLoudspeaker()
}

export async function reassertAudioSession(): Promise<void> {
  applyWebAudioSessionType()
  await preferLoudspeaker()
}
