export function timeCapture(
  event: MessageEvent<unknown>,
  handler: (event: MessageEvent<unknown>) => void,
  callbacks: number[],
): void {
  const start = performance.now()
  handler(event)
  if (event.data instanceof Float32Array) callbacks.push(performance.now() - start)
}

export function profileRounds(value?: string): number {
  const count = Number(value ?? 10)
  if (!Number.isInteger(count) || count < 1 || count > 1800)
    throw new Error('Expected 1 to 1800 rounds')
  return count
}

export function profileStats(times: (number | null)[]) {
  const sorted = times.filter((v): v is number => v !== null).sort((a, b) => a - b)
  const quantile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1] ?? null
  return {
    observed: sorted.length,
    missed: times.length - sorted.length,
    median: quantile(0.5),
    p90: quantile(0.9),
    max: quantile(1),
  }
}

export function cpuSample(stat: string) {
  const fields = stat
    .slice(stat.lastIndexOf(')') + 1)
    .trim()
    .split(/\s+/)
  const ticks = Number(fields[11]) + Number(fields[12])
  return Number.isFinite(ticks) && fields[19] ? { ticks, start: fields[19] } : null
}

type Sample = ReturnType<typeof cpuSample>
export function processLoad(
  before: Sample,
  after: Sample,
  tickRate: number,
  elapsedMs: number,
): number | null {
  if (!before || !after) return null
  if (before.start !== after.start || after.ticks < before.ticks) return null
  if (!(tickRate > 0 && elapsedMs > 0)) return null
  return Math.round((1e6 * (after.ticks - before.ticks)) / (tickRate * elapsedMs)) / 10
}

function numericField(text: string, key: string): number | null {
  const match = text
    .split('\n')
    .map((s) => s.trim())
    .find((s) => s.startsWith(key + ': '))
  const value = Number(match?.slice(key.length + 2))
  return Number.isFinite(value) ? value : null
}

function powerState(battery: string): boolean | null {
  const values = battery.match(/(?:AC|USB|Wireless|Dock) powered: (true|false)/g)
  return values?.some((line) => line.endsWith('true')) ?? null
}

export function deviceSnapshot(battery: string, thermal: string, emulator: boolean) {
  const values = emulator ? '' : battery
  const level = numericField(values, 'level')
  const scale = numericField(values, 'scale')
  const temp = numericField(values, 'temperature')
  return {
    powered: powerState(values),
    batteryC: temp === null ? null : temp / 10,
    voltageMv: numericField(values, 'voltage'),
    chargeUAh: numericField(values, 'Charge counter'),
    batteryPercent: level !== null && scale ? (100 * level) / scale : null,
    thermalStatus: emulator ? null : numericField(thermal, 'Thermal Status'),
  }
}

type Snapshot = ReturnType<typeof deviceSnapshot>

function unplugged(value: Snapshot) {
  if (value.powered !== false || !value.chargeUAh || !value.voltageMv) return null
  if (value.chargeUAh < 0 || value.voltageMv < 0) return null
  return { charge: value.chargeUAh, voltage: value.voltageMv }
}

export function dischargeMWh(before: Snapshot, after: Snapshot): number | null {
  const a = unplugged(before)
  const b = unplugged(after)
  if (!a || !b || a.charge <= b.charge) return null
  return ((a.charge - b.charge) * (a.voltage + b.voltage)) / 2e6
}

export function parseReport(log: string, run?: string): unknown {
  for (const match of log.matchAll(/ANYSTRING_PROFILE (\{.+\})/g)) {
    try {
      const data: unknown = JSON.parse(match[1])
      if (run === undefined) return data
      if (typeof data === 'object' && data && 'run' in data && data.run === run)
        return data
    } catch {
      // A partially flushed native log line may end at an inner brace.
      continue
    }
  }
  return null
}

function observed(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'observed' in value &&
    Number(value.observed) > 0
  )
}

export function validReport(value: unknown): boolean {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('invalid' in value) ||
    value.invalid !== false
  )
    return false
  return ['domMs', 'twoFramesMs', 'frameMs', 'handlerMs'].every((key) =>
    observed(Reflect.get(value, key)),
  )
}

export function profileInFocus(windowStatus: string): boolean | null {
  const focus = windowStatus.split('\n').find((line) => line.includes('mCurrentFocus='))
  return focus?.includes('com.badkirill.anystring.profile/') ?? null
}

// Android may update the renderer independently of the OS or the app.
function currentWebView(status: string): string | null {
  const match = /Current WebView package \(name, version\): \(([\w.]+), ([\d.]+)\)/.exec(
    status,
  )
  return match ? match[1] + '@' + match[2] : null
}

export function webViewRuntime(start: string, finish: string) {
  const before = currentWebView(start)
  const after = currentWebView(finish)
  return { before, after, changed: before && after ? before !== after : null }
}

export interface FrameGap {
  start: number
  end: number
  stampDelta: number | null
}

type TimedTask = Pick<PerformanceEntry, 'startTime' | 'duration'>

// Both timelines are chronological. A task ending at the previous callback
// or starting at this one cannot have blocked the interval between them.
function taskOverlaps(tasks: TimedTask[]) {
  let index = 0
  return (gap: FrameGap) => {
    let task = tasks.at(index)
    while (task && task.startTime + task.duration <= gap.start) {
      index++
      task = tasks.at(index)
    }
    return task !== undefined && task.startTime < gap.end
  }
}

function lateFrame(gap: FrameGap): boolean {
  return gap.stampDelta !== null && gap.stampDelta > 50
}

export function summarizeGaps(gaps: FrameGap[], tasks: TimedTask[] | null) {
  const busy = tasks === null ? null : gaps.filter(taskOverlaps(tasks))
  return {
    lateTimestamps: gaps.filter(lateFrame).length,
    unknownTimestamps: gaps.filter((gap) => gap.stampDelta === null).length,
    withLongTask: busy?.length ?? null,
    withBoth: busy?.filter(lateFrame).length ?? null,
  }
}
