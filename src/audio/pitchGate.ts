let suppressedUntilMs = 0
let revision = 0
const previews = new Set<(ms: number) => void>()

// A new worker needs all five floor observations when playback ends.
export function watchPreviews(notify: (ms: number) => void): () => void {
  const remaining = suppressedUntilMs - performance.now()
  if (remaining > 0) notify(remaining)
  previews.add(notify)
  return () => {
    previews.delete(notify)
  }
}

export function pitchGateRevision(): number {
  return revision
}

export function suppressPitchDetection(durationMs: number): () => void {
  const previous = suppressedUntilMs
  const owner = ++revision
  suppressedUntilMs = Math.max(previous, performance.now() + durationMs)
  for (const notify of previews) notify(durationMs)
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
