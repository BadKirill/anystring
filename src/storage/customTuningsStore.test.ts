import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PRESET_TUNINGS, type Tuning } from '../core/tunings'
import {
  createCustomId,
  deleteCustomTuning,
  mergePickerTunings,
  normalizeTuning,
  migrateLegacyTunings,
  readActiveTuning,
  readCustomTunings,
  renameCustomTuning,
  saveCustomTuning,
  upsertInList,
  writeActiveTuning,
} from './customTuningsStore'

function firstPreset(): Tuning {
  const preset = PRESET_TUNINGS[0]
  if (!preset) {
    throw new Error('expected at least one preset tuning')
  }
  return preset
}

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
    clear: () => {
      data.clear()
    },
    key: () => null,
    get length() {
      return data.size
    },
  }
}

const TUNING: Tuning = {
  id: 'custom-1',
  name: 'Demiurge',
  instrument: 'bass',
  strings: [
    { pitch: { note: 'F', octave: 1 } },
    { pitch: { note: 'A#', octave: 1 } },
    { pitch: { note: 'D#', octave: 2 } },
    { pitch: { note: 'G#', octave: 2 } },
  ],
}

describe('customTuningsStore', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
  })

  it('starts empty', () => {
    expect(readCustomTunings()).toEqual([])
  })

  it('saves and lists a tuning', () => {
    saveCustomTuning(TUNING)
    expect(readCustomTunings()).toEqual([TUNING])
  })

  it('replaces a tuning saved with the same id', () => {
    saveCustomTuning(TUNING)
    saveCustomTuning({ ...TUNING, name: 'Renamed' })
    expect(readCustomTunings()).toHaveLength(1)
    expect(readCustomTunings()[0]?.name).toBe('Renamed')
  })

  it('EC-legacy-delete drops a tuning that still sits in a legacy key', () => {
    localStorage.setItem('anytune.customTunings', JSON.stringify([TUNING]))
    expect(readCustomTunings()).toEqual([TUNING])
    deleteCustomTuning(TUNING.id)
    expect(readCustomTunings()).toEqual([])
    expect(localStorage.getItem('anytune.customTunings')).toBeNull()
  })

  it('EC-dedupe collapses identical instrument, name, and pitches', () => {
    saveCustomTuning(TUNING)
    saveCustomTuning({ ...TUNING, id: 'custom-2' })
    const saved = readCustomTunings()
    expect(saved).toHaveLength(1)
    expect(saved[0]?.id).toBe('custom-2')
    expect(saved[0]?.strings).toEqual(TUNING.strings)
  })

  it('EC-unique-id keeps two ids distinct inside the same millisecond', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    expect(createCustomId()).not.toBe(createCustomId())
    vi.restoreAllMocks()
  })

  it('EC-bad-note EC-partial-string drops unknown notes and keeps the rest', () => {
    expect(
      normalizeTuning({
        id: 'custom-bad',
        name: 'Bad',
        instrument: 'guitar',
        strings: [{ pitch: { note: 'H', octave: 2 } }],
      }),
    ).toBeNull()
    expect(
      normalizeTuning({
        id: 'custom-mix',
        name: 'Mix',
        instrument: 'guitar',
        strings: [
          { pitch: { note: 'E', octave: 2 } },
          { pitch: { note: 'Bb', octave: 2 } },
          { pitch: { note: 'A', octave: 9 } },
          { pitch: { note: 'D', octave: 2.5 } },
        ],
      }),
    ).toEqual({
      id: 'custom-mix',
      name: 'Mix',
      instrument: 'guitar',
      strings: [{ pitch: { note: 'E', octave: 2 } }],
    })
  })

  it('persists custom tunings through B8', () => {
    const high: Tuning = { ...TUNING, strings: [{ pitch: { note: 'B', octave: 8 } }] }
    saveCustomTuning(high)
    expect(readCustomTunings()).toEqual([high])
  })

  it('removes a tuning by id', () => {
    saveCustomTuning(TUNING)
    deleteCustomTuning(TUNING.id)
    expect(readCustomTunings()).toEqual([])
  })

  it('EC-corrupt-json recovers from corrupted storage', () => {
    localStorage.setItem('anystring.v2.customTunings', 'not json {')
    expect(readCustomTunings()).toEqual([])
  })

  it('loads legacy array-only storage', () => {
    localStorage.setItem('anytune.customTunings', JSON.stringify([TUNING]))
    expect(readCustomTunings()).toEqual([TUNING])
  })

  it('does not save built-in presets as custom tunings', () => {
    const preset = firstPreset()
    saveCustomTuning(preset)
    expect(readCustomTunings()).toEqual([])
  })

  it('restores the last active custom tuning', () => {
    saveCustomTuning(TUNING)
    expect(readActiveTuning()).toEqual(TUNING)
  })

  it('falls back to session storage when local storage is empty', () => {
    sessionStorage.setItem(
      'anystring.v2.customTunings.session',
      JSON.stringify({ v: 2, tunings: [TUNING] }),
    )
    expect(readCustomTunings()).toEqual([TUNING])
  })

  it('normalizes string octaves when loading legacy storage', () => {
    localStorage.setItem(
      'anytune.customTunings',
      JSON.stringify([
        {
          ...TUNING,
          strings: [{ pitch: { note: 'F', octave: '1' } }],
        },
      ]),
    )
    expect(readCustomTunings()).toEqual([
      {
        ...TUNING,
        strings: [{ pitch: { note: 'F', octave: 1 } }],
      },
    ])
  })

  it('restores last active tuning from legacy session storage', () => {
    sessionStorage.setItem('anytune.lastActiveTuning.session', JSON.stringify(TUNING))
    expect(readActiveTuning()).toEqual(TUNING)
  })

  it('includes the active saved tuning when storage is stale', () => {
    expect(mergePickerTunings([], TUNING)).toEqual([TUNING])
  })

  it('migrates renamed legacy presets into my tunings', () => {
    const preset = firstPreset()
    const renamed = { ...preset, name: 'Test123' }
    sessionStorage.setItem('anytune.lastActiveTuning.session', JSON.stringify(renamed))
    const active = readActiveTuning()
    expect(active?.name).toBe('Test123')
    expect(active?.id.startsWith('custom-')).toBe(true)
    expect(mergePickerTunings([], active ?? TUNING)).toHaveLength(1)
  })

  it('renames a saved tuning', () => {
    saveCustomTuning(TUNING)
    const updated = renameCustomTuning(TUNING.id, 'New name')
    expect(updated?.name).toBe('New name')
    expect(readCustomTunings()[0]?.name).toBe('New name')
  })

  it('dedupes identical tunings saved with different ids', () => {
    saveCustomTuning(TUNING)
    saveCustomTuning({ ...TUNING, id: 'custom-2' })
    expect(readCustomTunings()).toHaveLength(1)
    expect(mergePickerTunings(readCustomTunings(), TUNING)).toHaveLength(1)
  })

  it('loads legacy user-owned ids that do not use the custom- prefix', () => {
    const legacy: Tuning = { ...TUNING, id: 'user-tuning-42' }
    localStorage.setItem('anytune.customTunings', JSON.stringify([legacy]))
    expect(readCustomTunings()).toEqual([legacy])
    expect(mergePickerTunings(readCustomTunings(), legacy)).toEqual([legacy])
  })

  it('lists the active tuning when only the active key is set', () => {
    localStorage.setItem('anystring.v2.activeTuning', JSON.stringify(TUNING))
    expect(readCustomTunings()).toEqual([TUNING])
    expect(mergePickerTunings(readCustomTunings(), TUNING)).toEqual([TUNING])
  })

  it('adopts tunings saved before the Anystring rename', () => {
    localStorage.setItem(
      'anytune.v2.customTunings',
      JSON.stringify({ v: 2, tunings: [TUNING] }),
    )
    expect(readCustomTunings()).toEqual([TUNING])
    expect(localStorage.getItem('anystring.v2.customTunings')).toBeNull()
    migrateLegacyTunings()
    expect(localStorage.getItem('anystring.v2.customTunings')).toContain(TUNING.name)
  })

  it('adopts the active tuning saved before the Anystring rename', () => {
    localStorage.setItem('anytune.v2.activeTuning', JSON.stringify(TUNING))
    expect(readActiveTuning()).toEqual(TUNING)
  })

  it('does not persist the live selection while building the picker list', () => {
    const live: Tuning = { ...TUNING, id: 'custom-live', name: 'Testing' }
    expect(mergePickerTunings([], live)).toEqual([live])
    expect(readCustomTunings()).toEqual([])
  })

  it('upserts into an in-memory list', () => {
    expect(upsertInList([], TUNING)).toEqual([TUNING])
    expect(upsertInList([TUNING], { ...TUNING, name: 'Renamed' })).toEqual([
      { ...TUNING, name: 'Renamed' },
    ])
  })

  it('EC-bowed-instrument accepts violin, viola, cello, and double bass tunings', () => {
    for (const instrument of ['violin', 'viola', 'cello', 'double-bass']) {
      const tuning = {
        id: `custom-${instrument}`,
        name: 'Mine',
        instrument,
        strings: [{ pitch: { note: 'G', octave: 3 } }],
      }
      expect(normalizeTuning(tuning)).toEqual(tuning)
    }
  })

  it('EC-unknown-instrument accepts ukulele tunings and rejects unknown instruments', () => {
    const ukulele: Tuning = {
      id: 'custom-uke',
      name: 'My uke',
      instrument: 'ukulele',
      strings: [{ pitch: { note: 'G', octave: 4 } }],
    }
    expect(normalizeTuning(ukulele)).toEqual(ukulele)
    expect(
      normalizeTuning({
        id: 'custom-uke',
        name: 'My uke',
        instrument: 'banjo',
        strings: [{ pitch: { note: 'G', octave: 4 } }],
      }),
    ).toBeNull()
  })

  it('EC-quota rejects malformed tunings and quota failures without throwing', () => {
    expect(normalizeTuning(null)).toBeNull()
    expect(
      normalizeTuning({ id: 1, name: 'x', instrument: 'guitar', strings: [] }),
    ).toBeNull()
    expect(
      normalizeTuning({
        id: 'custom-bad',
        name: 'Bad',
        instrument: 'guitar',
        strings: [{ pitch: { note: 1, octave: 2 } }],
      }),
    ).toBeNull()
    expect(
      normalizeTuning({
        id: 'custom-bad',
        name: 'Bad',
        instrument: 'guitar',
        strings: [{ pitch: { note: 'E', octave: 'nope' } }],
      }),
    ).toBeNull()
    expect(
      normalizeTuning({
        id: 'custom-bad',
        name: 'Bad',
        instrument: 'guitar',
        strings: [{ pitch: { note: 'E', octave: '' } }],
      }),
    ).toBeNull()
    expect(
      normalizeTuning({
        id: 'custom-bad',
        name: 'Bad',
        instrument: 'guitar',
        strings: ['nope'],
      }),
    ).toBeNull()
    localStorage.setItem(
      'anystring.v2.customTunings',
      JSON.stringify({ v: 2, tunings: null }),
    )
    expect(readCustomTunings()).toEqual([])
    const exploding: Storage = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('quota')
      },
    }
    vi.stubGlobal('localStorage', exploding)
    vi.stubGlobal('sessionStorage', exploding)
    expect(() => {
      saveCustomTuning(TUNING)
    }).not.toThrow()
  })

  it('EC-active-preset restores each built-in by id without listing it as a custom', () => {
    saveCustomTuning(TUNING)
    for (const preset of PRESET_TUNINGS) {
      writeActiveTuning(preset)
      sessionStorage.clear()
      expect(readActiveTuning()).toEqual(preset)
      expect(readCustomTunings()).toEqual([TUNING])
      expect(upsertInList([], preset)).toEqual([])
    }
    renameCustomTuning(TUNING.id, 'Other')
    deleteCustomTuning(TUNING.id)
    expect(readActiveTuning()).toEqual(PRESET_TUNINGS[PRESET_TUNINGS.length - 1])
    expect(renameCustomTuning('missing', 'Nope')).toBeNull()
  })

  it('EC-preset-fallback recovers a preset from the active key when lists are unavailable', () => {
    const preset = firstPreset()
    localStorage.setItem('anystring.v2.activeTuning', JSON.stringify(preset))
    expect(readActiveTuning()).toEqual(preset)
    expect(readCustomTunings()).toEqual([])
    migrateLegacyTunings()
    localStorage.removeItem('anystring.v2.activeTuning')
    sessionStorage.clear()
    expect(readActiveTuning()).toEqual(preset)
  })

  it('EC-active-invalid ignores unknown and draft ids without reviving stale selections', () => {
    writeActiveTuning(firstPreset())
    for (const activeId of ['custom-draft', 'removed-preset', null]) {
      localStorage.setItem(
        'anystring.v2.customTunings',
        JSON.stringify({ v: 2, activeId, tunings: [TUNING] }),
      )
      expect(readActiveTuning()).toBeNull()
      expect(readCustomTunings()).toEqual([TUNING])
    }
  })

  it('keeps the active id when an inactive tuning is renamed, even after restart', () => {
    const active = { ...TUNING, id: 'custom-2', name: 'Active' }
    saveCustomTuning(TUNING)
    saveCustomTuning(active)
    renameCustomTuning(TUNING.id, 'Renamed')
    vi.stubGlobal('sessionStorage', memoryStorage())
    expect(readActiveTuning()).toEqual(active)
    expect(readCustomTunings().map((entry) => entry.name)).toEqual(['Renamed', 'Active'])
    renameCustomTuning(active.id, 'Current')
    expect(readActiveTuning()?.name).toBe('Current')
  })

  it('does not restore a deleted tuning from a stale tab even on the next save', () => {
    saveCustomTuning(TUNING)
    const staleTab = sessionStorage
    vi.stubGlobal('sessionStorage', memoryStorage())
    deleteCustomTuning(TUNING.id)
    vi.stubGlobal('sessionStorage', staleTab)
    expect(readActiveTuning()).toBeNull()
    expect(readCustomTunings()).toEqual([])
    writeActiveTuning(TUNING)
    const next = { ...TUNING, id: 'custom-2', name: 'Other' }
    saveCustomTuning(next)
    expect(readCustomTunings()).toEqual([next])
  })

  it('ignores a stale v2 active copy when a durable list is empty', () => {
    localStorage.setItem(
      'anystring.v2.customTunings',
      JSON.stringify({ v: 2, tunings: [] }),
    )
    localStorage.setItem('anystring.v2.activeTuning', JSON.stringify(TUNING))
    expect(readActiveTuning()).toBeNull()
    expect(readCustomTunings()).toEqual([])
  })

  it('can still save in the session when local storage is inaccessible', () => {
    vi.stubGlobal('localStorage', undefined)
    try {
      saveCustomTuning(TUNING)
      expect(readActiveTuning()).toEqual(TUNING)
      expect(readCustomTunings()).toEqual([TUNING])
      deleteCustomTuning(TUNING.id)
      expect(readCustomTunings()).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('tolerates throwing storage accessors, including during removal', () => {
    const denied = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(globalThis, key, { configurable: true, get: denied })
    }
    try {
      expect(readActiveTuning()).toBeNull()
      expect(readCustomTunings()).toEqual([])
      saveCustomTuning(TUNING)
      deleteCustomTuning(TUNING.id)
      writeActiveTuning(firstPreset())
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
