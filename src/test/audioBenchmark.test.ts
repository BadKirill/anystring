import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { it, expect } from 'vitest'
import { midiToPitch, midiToFrequency } from '../core/music'
import { INSTRUMENTS, type Instrument } from '../core/tunings'
import { loadFixture, measure } from './recording'
import { cases, clips, profiles, suites } from './recordingCorpus'
import { condition, level } from './recordingConditions'
import { calibration, calibratedTone } from './calibration'
import { roomMix, reflected } from './room'
import {
  pairedLatency,
  summarize,
  regressions,
  formatSummary,
  type Observation,
} from './audioMetrics'

function run(
  instrument: Instrument,
  name: string,
  midi: number,
  hz: number,
  pcm: Float32Array,
  kind: Observation['kind'] = 'note',
): Observation {
  const start = performance.now()
  const metrics = measure(pcm, midiToPitch(midi), hz, 0, instrument)
  return {
    ...metrics,
    processingMs: performance.now() - start,
    name,
    kind,
    instrument: kind === 'noise' ? 'background' : instrument,
  }
}

function recordings(): Observation[] {
  const rows: Observation[] = []
  for (const [name, midi, hz] of clips) {
    const pcm = loadFixture(name + '.wav', 'recorded-strings')
    const instrument = name.startsWith('bass') ? 'bass' : 'guitar'
    for (const scenario of cases) {
      rows.push(
        run(
          instrument,
          name + JSON.stringify(scenario),
          midi,
          hz,
          condition(pcm, hz, scenario),
        ),
      )
    }
  }
  for (const { instrument, takes } of suites) {
    for (const [name, midi, hz] of takes) {
      const pcm = loadFixture(instrument + '-' + name + '.wav', 'recorded-strings')
      for (const [label, profile] of Object.entries(profiles)) {
        rows.push(
          run(
            instrument,
            name + ' ' + label,
            midi,
            hz,
            profile ? condition(pcm, hz, profile) : pcm,
          ),
        )
      }
    }
  }
  return rows
}

function controls(): Observation[] {
  const rows: Observation[] = []
  for (const { instrument, midi } of calibration) {
    for (const cents of [-25, -15, -10, -9, 9, 10, 15, 25]) {
      const hz = midiToFrequency(midi) * 2 ** (cents / 1200)
      rows.push(
        run(
          instrument,
          'offset ' + String(cents),
          midi,
          hz,
          calibratedTone(hz, 44100),
          'detuned',
        ),
      )
    }
  }
  for (const name of ['fan', 'crowd', 'traffic']) {
    const ambient = loadFixture(name + '.wav', 'room')
    for (const db of [-24, -42, -56]) {
      rows.push(run('guitar', name + String(db), 40, 82.44, level(ambient, db), 'noise'))
    }
    for (const [file, midi, hz] of [
      ['nylon-e2', 40, 82.44],
      ['nylon-e4', 64, 329.84],
    ] as const) {
      const tone = reflected(loadFixture(file + '.wav', 'room'))
      rows.push(run('guitar', name + file, midi, hz, roomMix(tone, -24, ambient, 15)))
    }
  }
  return rows
}

function report() {
  const rows = [...recordings(), ...controls()]
  const instruments = [...INSTRUMENTS, 'background']
  const scores = instruments.map((instrument) => ({
    instrument,
    score: summarize(rows.filter((r) => r.instrument === instrument)),
  }))
  return { version: 1, scores, rows }
}

type Report = ReturnType<typeof report>
function compare(base: Report, head: Report, output: string) {
  const failed: string[] = []
  const paired = [
    '',
    '### Same takes detected in both versions',
    '| Instrument | Matched | Lost | Median ms | P90 ms |',
    '| --- | --- | --- | --- | --- |',
  ]
  const change = (a: number | null, b: number | null) =>
    String(a ?? '—') + ' → ' + String(b ?? '—')
  const lines = [
    '## Audio quality · base → PR',
    '| Instrument | Takes | Correct windows | Median ¢ | P90 ¢ | Median ms | P90 ms | Wrong | Octaves | False green | Noise | ms/window | Check |',
    '|' + ' --- |'.repeat(13),
  ]
  for (const { instrument, score } of base.scores) {
    const next = head.scores.find((s) => s.instrument === instrument)
    if (!next) throw new Error('Missing ' + instrument)
    const cases = (data: Report) => data.rows.filter((r) => r.instrument === instrument)
    const pair = pairedLatency(cases(base), cases(head))
    const losses = regressions(
      { ...score, ...pair.base },
      { ...next.score, ...pair.head },
    )
    if (pair.lost > 0) losses.push('lost')
    lines.push(formatSummary(instrument, score, next.score, losses))
    if (score.takes)
      paired.push(
        '| ' +
          [
            instrument,
            pair.matched,
            pair.lost,
            change(pair.base.medianMs, pair.head.medianMs),
            change(pair.base.p90Ms, pair.head.p90Ms),
          ].join(' | ') +
          ' |',
      )
    if (losses.length) failed.push(instrument)
  }
  const markdown = lines.concat(paired).join('\n') + '\n'
  writeFileSync(join(output, 'summary.md'), markdown)
  const summary = process.env.GITHUB_STEP_SUMMARY
  if (summary) appendFileSync(summary, markdown)
  console.log(markdown)
  expect(head.rows.map((r) => r.name)).toEqual(base.rows.map((r) => r.name))
  expect(failed, 'Quality regressions').toEqual([])
}

const output = process.env.AUDIO_QUALITY_DIR
if (output) {
  it('compares matching audio cases using the same harness', () => {
    const data = report()
    const basePath = join(output, 'base.json')
    const isBase = process.env.AUDIO_VARIANT === 'base'
    writeFileSync(
      isBase ? basePath : join(output, 'head.json'),
      JSON.stringify(data, null, 2),
    )
    if (!isBase)
      compare(JSON.parse(readFileSync(basePath, 'utf8')) as Report, data, output)
  }, 120000)
} else {
  it('lists every instrument exactly once in calibration controls', () => {
    expect(calibration.map((row) => row.instrument)).toEqual(INSTRUMENTS)
  })
}
