const WINDOW_SIZE = 8192
const POST_INTERVAL_FRAMES = 4096

// Raw RMS bounds the DC-corrected RMS from above. Below 0.000125 / 4
// the noise estimator clamps to the same floor. DC instead resets it.
const IDLE_ENERGY = WINDOW_SIZE * 0.00003 ** 2
type Quiet = 'dc' | 'floor' | undefined

function quietKind(samples: Float32Array): Quiet {
  const first = samples[0] ?? 0
  let energy = first * first
  let constant = true
  for (let i = 1; i < samples.length; i++) {
    const x = samples[i] ?? 0
    energy += x * x
    if (energy > IDLE_ENERGY || !Number.isFinite(energy)) return undefined
    if (x !== first) constant = false
  }
  return constant ? 'dc' : 'floor'
}

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly ring = new Float32Array(WINDOW_SIZE)
  private readonly frame = new Float32Array(WINDOW_SIZE)
  private writeIndex = 0
  private framesSincePost = 0
  private filled = 0

  private readonly warmup = Math.max(
    6,
    Math.ceil((2 * sampleRate) / POST_INTERVAL_FRAMES),
  )
  private readonly heartbeat = Math.max(
    2,
    Math.ceil(sampleRate / (2 * POST_INTERVAL_FRAMES)),
  )
  private kind: Quiet
  private streak = 0
  private gap = 0
  private previewHops = 0
  private idle = false
  private stopping = false

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data === 'stop') this.stopping = true
      else if (
        typeof event.data === 'object' &&
        event.data &&
        'previewMs' in event.data &&
        typeof event.data.previewMs === 'number'
      ) {
        const hops = Math.ceil(
          (event.data.previewMs * sampleRate) / (1000 * POST_INTERVAL_FRAMES),
        )
        this.previewHops = Math.max(this.previewHops, hops)
      }
    }
  }

  process(inputs: Float32Array[][]): boolean {
    // Closing the AudioContext first can strand an always-active processor.
    if (this.stopping) {
      this.port.postMessage('stopped')
      return false
    }
    const channel = inputs[0]?.[0]
    if (!channel) {
      return true
    }
    this.append(channel)
    this.framesSincePost += channel.length
    if (this.framesSincePost >= POST_INTERVAL_FRAMES && this.filled >= WINDOW_SIZE) {
      this.framesSincePost = 0
      if (this.shouldPost()) this.postWindow()
    }
    return true
  }

  private shouldPost(): boolean {
    const kind = this.previewHops > 0 ? undefined : quietKind(this.ring)
    if (this.previewHops > 0) this.previewHops--
    if (kind !== this.kind || !kind) this.streak = 0
    this.kind = kind
    const idle = kind !== undefined && ++this.streak >= this.warmup
    if (idle !== this.idle) {
      this.idle = idle
      this.port.postMessage(idle ? 'idle' : 'active')
    }
    if (idle && ++this.gap < this.heartbeat) return false
    this.gap = 0
    return true
  }

  private append(samples: Float32Array): void {
    const tail = WINDOW_SIZE - this.writeIndex
    if (samples.length >= WINDOW_SIZE) {
      this.ring.set(samples.subarray(-WINDOW_SIZE))
      this.writeIndex = 0
    } else if (samples.length <= tail) {
      this.ring.set(samples, this.writeIndex)
      this.writeIndex = (this.writeIndex + samples.length) % WINDOW_SIZE
    } else {
      this.ring.set(samples.subarray(0, tail), this.writeIndex)
      this.ring.set(samples.subarray(tail))
      this.writeIndex = samples.length - tail
    }
    this.filled = Math.min(this.filled + samples.length, WINDOW_SIZE)
  }

  private postWindow(): void {
    const tail = WINDOW_SIZE - this.writeIndex
    this.frame.set(this.ring.subarray(this.writeIndex))
    this.frame.set(this.ring.subarray(0, this.writeIndex), tail)
    // Structured clone takes a snapshot before returning. Both buffers stay reusable.
    this.port.postMessage(this.frame)
  }
}

registerProcessor('capture-processor', CaptureProcessor)
