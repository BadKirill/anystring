let suppressedUntilMs = 0
let revision = 0

export function pitchGateRevision(): number {
  return revision
}

export function suppressPitchDetection(durationMs: number): void {
  revision += 1
  suppressedUntilMs = Math.max(suppressedUntilMs, performance.now() + durationMs)
}

export function isPitchDetectionSuppressed(): boolean {
  return performance.now() < suppressedUntilMs
}
