import type { EncoderRequest } from '@/types/studio'
import { runJob } from './codec'

self.addEventListener('message', ({ data }: MessageEvent<EncoderRequest>) => {
  try {
    const result = runJob(data)
    const buffers = new Set([
      result.bytes.buffer,
      ...result.frames.map(frame => frame.pixels.buffer),
      ...result.originals.map(image => image.data.buffer),
      ...result.comparisons.flatMap(group => [
        group.bytes.buffer,
        ...group.frames.map(frame => frame.pixels.buffer),
        ...group.after.map(frame => frame.pixels.buffer),
      ]),
    ])

    self.postMessage(result, {
      transfer: [...buffers],
    })
  } catch (cause) {
    self.postMessage(
      {
        message: cause instanceof Error ? cause.message : 'error.encode',
      },
      {
        transfer: [],
      },
    )
  }
})
