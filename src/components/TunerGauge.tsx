import { memo, useLayoutEffect, useRef } from 'react'

const GAUGE_RANGE_CENTS = 50
const NEEDLE_MAX_DEGREES = 60

interface TunerGaugeProps {
  cents: number | null

  targetLabel: string | null
  inTune: boolean

  chromatic?: boolean
}

function needleAngle(cents: number | null): number {
  if (cents === null) {
    return 0
  }
  const clamped = Math.max(-GAUGE_RANGE_CENTS, Math.min(GAUGE_RANGE_CENTS, cents))
  return (clamped / GAUGE_RANGE_CENTS) * NEEDLE_MAX_DEGREES
}

function tickMarks(): { angle: number; major: boolean }[] {
  const ticks: { angle: number; major: boolean }[] = []
  for (let cents = -GAUGE_RANGE_CENTS; cents <= GAUGE_RANGE_CENTS; cents += 10) {
    ticks.push({ angle: needleAngle(cents), major: cents % 50 === 0 })
  }
  return ticks
}

const gaugeTicks = tickMarks().map(({ angle: tick, major }) => (
  <line
    key={tick}
    x1="100"
    y1="24"
    x2="100"
    y2={major ? 34 : 30}
    stroke="var(--muted)"
    strokeWidth={major ? 2 : 1}
    transform={`rotate(${String(tick)} 100 100)`}
  />
))

function ChromaticFlatSharpMarks() {
  return (
    <>
      <text
        x="36"
        y="108"
        textAnchor="middle"
        fill="var(--muted)"
        fontSize="18"
        fontWeight="600"
      >
        ♭
      </text>
      <text
        x="164"
        y="108"
        textAnchor="middle"
        fill="var(--muted)"
        fontSize="18"
        fontWeight="600"
      >
        #
      </text>
    </>
  )
}

interface NeedleProps {
  cents: number | null
  color: string
}

// A quarter cent moves the tip less than one CSS pixel even on the 520px
// gauge. Compare with the last rendered value so slow turns still accumulate.
function samePosition(previous: NeedleProps, next: NeedleProps): boolean {
  if (previous.color !== next.color) return false
  if (previous.cents === null || next.cents === null) return previous.cents === next.cents
  if (Math.max(Math.abs(previous.cents), Math.abs(next.cents)) >= GAUGE_RANGE_CENTS)
    return needleAngle(previous.cents) === needleAngle(next.cents)
  return (
    Math.sign(previous.cents) === Math.sign(next.cents) &&
    Math.abs(previous.cents - next.cents) < 0.25
  )
}

const Needle = memo(function Needle({ cents, color }: NeedleProps) {
  // A target that starts centered can stay in the dial's paint layer.
  // Once moving, keep the hint through center until the keyed needle resets.
  const moved = useRef(false)
  const needsLayer = moved.current || (cents !== null && cents !== 0)
  useLayoutEffect(() => {
    moved.current = needsLayer
  }, [needsLayer])

  return (
    <line
      className="gauge-needle"
      data-moving={needsLayer}
      x1="100"
      y1="100"
      x2="100"
      y2="30"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      style={{
        transform: `rotate(${String(needleAngle(cents))}deg)`,
        opacity: cents === null ? 0.4 : 1,
      }}
    />
  )
}, samePosition)

export function TunerGauge({
  cents,
  targetLabel,
  inTune,
  chromatic = false,
}: TunerGaugeProps) {
  const mode = chromatic ? 'chromatic' : 'strings'
  const active = cents !== null
  const color = inTune ? 'var(--in-tune)' : active ? 'var(--accent)' : 'var(--muted)'

  return (
    <div className="gauge">
      <svg viewBox="0 0 200 120" role="img" aria-label="Tuning gauge">
        <path
          d="M 30 100 A 80 80 0 0 1 170 100"
          fill="none"
          stroke="var(--gauge-arc)"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {gaugeTicks}
        <circle cx="100" cy="100" r="5" fill={color} />
        {chromatic ? <ChromaticFlatSharpMarks /> : null}
        {/* Static artwork above a rotating line would need another compositor layer. */}
        <Needle
          key={active ? mode + (targetLabel ?? '') : 'idle'}
          cents={cents}
          color={color}
        />
      </svg>
      <div className={`gauge-note${inTune ? ' gauge-note-in-tune' : ''}`}>
        {targetLabel ?? '—'}
      </div>
    </div>
  )
}
