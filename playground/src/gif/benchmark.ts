import { encodeGif, encodeGifTwoPass, writeGif } from '@ntnyq/gifkit'
import { encodeGifInWorker } from '@ntnyq/gifkit/worker'
// oxlint-disable-next-line import/default -- Vite generates a worker constructor for ?worker imports.
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'
import type { Method, BenchRow, GifResult } from '@/types/studio'

/**
 * Wait for the next browser paint callback.
 * @returns The next animation frame timestamp
 */
const waitForFrame = () =>
  new Promise<number>(resolve => requestAnimationFrame(resolve))

/**
 * Time a single encoding method and monitor the browser frame interval.
 * @param method - Encoding method
 * @param result - Prepared source frames and options
 * @param workers - Parallel worker count
 * @param signal - Cancellation signal
 * @param onProgress - Callback for completed frames
 * @returns Measured latency, output size and throughput
 */
export async function measure(
  method: Method,
  result: GifResult,
  workers: number,
  signal: AbortSignal,
  onProgress: (count: number) => void,
): Promise<BenchRow> {
  const frames = result.originals.map((image, i) => ({
    pixels: image.data,
    delayMs: result.frames[i]!.delayMs,
  }))
  const options = result.options!

  await waitForFrame()
  let lastTime = performance.now()
  let maxGap = 0
  let rafId = 0

  function trackGap() {
    const time = performance.now()

    maxGap = Math.max(maxGap, time - lastTime)
    lastTime = time
    rafId = requestAnimationFrame(trackGap)
  }

  rafId = requestAnimationFrame(trackGap)

  try {
    signal.throwIfAborted()
    let bytes = 0
    const start = performance.now()

    switch (method) {
      case 'Main thread':
        bytes = encodeGif(frames, options).length
        break
      case 'Two-pass':
        bytes = encodeGifTwoPass(() => frames, options).length
        break
      case 'Streaming':
        await writeGif(frames, options, chunk => {
          bytes += chunk.length
        })
        break
      default:
        bytes = (
          await encodeGifInWorker(frames, {
            ...options,
            workerCount: method === 'Single worker' ? 1 : workers,
            createWorker: () => new GifWorker(),
            signal,
            onProgress: ({ completedFrames }) => onProgress(completedFrames),
          })
        ).length
    }

    const ms = Math.max(0.01, performance.now() - start)

    await waitForFrame()
    signal.throwIfAborted()

    return {
      method,
      bytes,
      ms,
      maxGap,
      fps: (1000 * frames.length) / ms,
    }
  } finally {
    cancelAnimationFrame(rafId)
  }
}
