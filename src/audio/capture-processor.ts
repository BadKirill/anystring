const WINDOW_SIZE = 8192
const POST_INTERVAL_FRAMES = 4096

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly ring = new Float32Array(WINDOW_SIZE)
  private readonly frame = new Float32Array(WINDOW_SIZE)
  private writeIndex = 0
  private framesSincePost = 0
  private filled = 0

  private stopping = false

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data === 'stop') this.stopping = true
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
      this.postWindow()
    }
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
