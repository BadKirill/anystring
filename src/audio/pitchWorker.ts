import { createPitchStep, type PitchWindow } from './pitchStep'

const step = createPitchStep()
self.onmessage = (event: MessageEvent<PitchWindow>) => {
  self.postMessage(step(event.data))
}
