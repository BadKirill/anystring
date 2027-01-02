import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { acceptPrivacyNotice, readPrivacyAccepted } from '../storage/privacyNotice'
import { isAnalyticsEnabled, setAnalyticsEnabled } from '../storage/telemetryStore'
import { memoryStorage } from '../test/memoryStorage'
import { defaultTrack } from './useUsageTelemetry'

describe('optional usage statistics', () => {
  const event = { type: 'mic.start' } as const
  const fetchMock = vi.fn().mockResolvedValue({ ok: true })
  const randomUUID = vi.fn(() => 'fixture-id')
  const digest = vi.fn().mockResolvedValue(new ArrayBuffer(32))

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('crypto', { randomUUID, subtle: { digest } })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    setAnalyticsEnabled(true)
  })

  it('does not initialize identifiers without consent, a configured app or permission', () => {
    const track = defaultTrack('app')
    track(event)
    acceptPrivacyNotice()
    defaultTrack('')(event)
    setAnalyticsEnabled(false)
    track(event)
    expect(randomUUID).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignores a missing randomUUID on fresh and returning installs', () => {
    acceptPrivacyNotice()
    vi.stubGlobal('crypto', {})
    const track = defaultTrack('app')
    track(event)
    localStorage.setItem('anystring.v2.analyticsClientId', 'existing')
    track(event)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fails closed when browser storage reads are denied', () => {
    acceptPrivacyNotice()
    const track = defaultTrack('app')
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    expect(readPrivacyAccepted()).toBeNull()
    track(event)
    expect(randomUUID).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not send events if the client id cannot be persisted', () => {
    acceptPrivacyNotice()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    defaultTrack('app')(event)
    expect(digest).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('EC-attempt-pending cannot revive a pending send by re-enabling before hashing finishes', async () => {
    acceptPrivacyNotice()
    const track = defaultTrack('app')
    track(event)
    setAnalyticsEnabled(false)
    setAnalyticsEnabled(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('blocks pending and subsequent requests even when saving opt-out fails', async () => {
    acceptPrivacyNotice()
    const track = defaultTrack('app')
    track(event)
    expect(digest).toHaveBeenCalledOnce()
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    expect(setAnalyticsEnabled(false)).toBe(false)
    expect(isAnalyticsEnabled()).toBe(false)
    track(event)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(digest).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()

    write.mockRestore()
    expect(setAnalyticsEnabled(true)).toBe(true)
    track(event)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
  })
})
