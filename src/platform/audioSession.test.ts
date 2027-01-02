import { beforeEach, describe, expect, it, vi } from 'vitest'

import { reassertAudioSession, setAudioSessionMode } from './audioSession'

const isNativePlatform = vi.hoisted(() => vi.fn(() => false))
const getPlatform = vi.hoisted(() => vi.fn(() => 'android'))
const releaseLoudspeaker = vi.hoisted(() => vi.fn(() => Promise.resolve()))
const preferLoudspeaker = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform, getPlatform },
  registerPlugin: () => ({ preferLoudspeaker, releaseLoudspeaker }),
}))

describe('audioSession', () => {
  beforeEach(() => {
    isNativePlatform.mockReset()
    isNativePlatform.mockReturnValue(false)
    getPlatform.mockReturnValue('android')
    releaseLoudspeaker.mockReset()
    preferLoudspeaker.mockReset()
    preferLoudspeaker.mockResolvedValue(undefined)
    setAudioSessionMode('playback')
  })

  it('maps capture and playback onto the web audio session type', () => {
    const session = { type: 'auto' as const }
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: session,
    })
    setAudioSessionMode('capture')
    expect(session.type).toBe('play-and-record')
    setAudioSessionMode('playback')
    expect(session.type).toBe('playback')
    void reassertAudioSession()
    expect(session.type).toBe('playback')
  })

  it('no-ops when the browser has no audioSession', () => {
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: undefined,
    })
    expect(() => {
      setAudioSessionMode('capture')
      void reassertAudioSession()
    }).not.toThrow()
  })

  it('EC-speaker-capture waits for the loudspeaker before a tone while the mic is open', async () => {
    const session = installSession()
    isNativePlatform.mockReturnValue(true)
    setAudioSessionMode('capture')
    expect(session.type).toBe('play-and-record')
    expect(preferLoudspeaker).toHaveBeenCalledOnce()

    let release: () => void = () => undefined
    preferLoudspeaker.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    let settled = false
    const pending = reassertAudioSession().then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    release()
    await pending
    expect(settled).toBe(true)
    expect(preferLoudspeaker).toHaveBeenCalledTimes(2)
  })

  it('releases the Android route once when capture ends, not on a playback tone', async () => {
    isNativePlatform.mockReturnValue(true)
    setAudioSessionMode('capture')
    setAudioSessionMode('playback')
    setAudioSessionMode('playback')
    await reassertAudioSession()
    expect(releaseLoudspeaker).toHaveBeenCalledOnce()
  })

  it('EC-speaker-ios releases the capture observer and reopens it on restart', async () => {
    isNativePlatform.mockReturnValue(true)
    getPlatform.mockReturnValue('ios')
    setAudioSessionMode('capture')
    setAudioSessionMode('playback')
    setAudioSessionMode('playback')
    await reassertAudioSession()
    expect(releaseLoudspeaker).toHaveBeenCalledOnce()
    setAudioSessionMode('capture')
    await reassertAudioSession()
    expect(preferLoudspeaker).toHaveBeenCalledTimes(3)
    setAudioSessionMode('playback')
    expect(releaseLoudspeaker).toHaveBeenCalledTimes(2)
  })

  it('EC-speaker-webkit continues routing when setting the web session fails', async () => {
    isNativePlatform.mockReturnValue(true)
    getPlatform.mockReturnValue('ios')
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: {
        set type(type: string) {
          throw new DOMException('Cannot select ' + type)
        },
      },
    })
    try {
      setAudioSessionMode('capture')
      await reassertAudioSession()
      expect(preferLoudspeaker).toHaveBeenCalledTimes(2)
      setAudioSessionMode('playback')
      expect(releaseLoudspeaker).toHaveBeenCalledOnce()
    } finally {
      installSession()
    }
  })

  it('EC-speaker-timeout bounds an unresponsive bridge and retries on the next tone', async () => {
    vi.useFakeTimers()
    try {
      isNativePlatform.mockReturnValue(true)
      setAudioSessionMode('capture')
      preferLoudspeaker.mockImplementationOnce(() => new Promise<void>(() => undefined))
      const ready = vi.fn()
      void reassertAudioSession().then(ready)
      await vi.advanceTimersByTimeAsync(100)
      expect(ready).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(400)
      expect(ready).toHaveBeenCalledOnce()
      await reassertAudioSession()
      expect(preferLoudspeaker).toHaveBeenCalledTimes(3)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('EC-speaker-playback does not move audio off headphones', async () => {
    const session = installSession()
    isNativePlatform.mockReturnValue(true)
    setAudioSessionMode('playback')
    await reassertAudioSession()
    expect(session.type).toBe('playback')
    expect(preferLoudspeaker).not.toHaveBeenCalled()
  })

  it('EC-speaker-denied keeps play-and-record when the route call fails', async () => {
    const session = installSession()
    isNativePlatform.mockReturnValue(true)
    setAudioSessionMode('capture')
    preferLoudspeaker.mockRejectedValue(new Error('no route'))
    await expect(reassertAudioSession()).resolves.toBeUndefined()
    expect(session.type).toBe('play-and-record')
  })

  it('EC-speaker-web does not ask a browser to move the route', async () => {
    const session = installSession()
    isNativePlatform.mockReturnValue(false)
    setAudioSessionMode('capture')
    await reassertAudioSession()
    expect(session.type).toBe('play-and-record')
    expect(preferLoudspeaker).not.toHaveBeenCalled()
  })
})

function installSession(): { type: string } {
  const session = { type: 'auto' }
  Object.defineProperty(navigator, 'audioSession', {
    configurable: true,
    value: session,
  })
  return session
}
