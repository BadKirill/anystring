let suppressedUntilMs = 0
let revision = 0

export function pitchGateRevision(): number {
  return revision
}

export function suppressPitchDetection(durationMs: number): () => void {
  const previous = suppressedUntilMs
  const owner = ++revision
  suppressedUntilMs = Math.max(previous, performance.now() + durationMs)
  return () => {
    // A stalled output can retract its own extension, never a newer pluck's.
    if (owner !== revision) return
    revision += 1
    suppressedUntilMs = previous
  }
}

export function isPitchDetectionSuppressed(): boolean {
  return performance.now() < suppressedUntilMs
}
