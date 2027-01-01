/* oxlint-disable eslint/no-await-in-loop -- One video element can seek to only one timestamp at a time. */
import { readGifImage } from '@ntnyq/gifkit/browser'
import { checkGifSize } from './frames'

/**
 * Plan aspect-preserving video sampling within the frame budget.
 * @param width - Target width in pixels
 * @param aspect - Source width divided by height
 * @param start - Start time in seconds
 * @param end - End time in seconds
 * @param fps - Requested frames per second
 * @returns Output dimensions, duration and sample count
 */
export function planClip(
  width: number,
  aspect: number,
  start: number,
  end: number,
  fps: number,
) {
  const height = Math.max(1, Math.round(width / aspect))
  const durationMs = Math.round((end - start) * 100) * 10

  if (!Number.isFinite(durationMs) || durationMs < 10 || start < 0) {
    throw new RangeError('error.range')
  }

  const count = Math.max(1, Math.round((durationMs * fps) / 1000))

  checkGifSize(width, height, count)

  if (height > 4096) {
    throw new RangeError('error.limit')
  }

  return {
    width,
    height,
    durationMs,
    count,
  }
}

/**
 * Wait for the media element to finish a cancellable seek.
 * @param video - Loaded video element
 * @param time - Target timestamp in seconds
 * @param signal - Cancellation signal
 * @returns Promise resolved once the frame is available
 */
function seek(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const events = new AbortController()
    const timer = setTimeout(() => finish(new Error('error.timeout')), 12000)

    function finish(reason?: unknown) {
      clearTimeout(timer)
      events.abort()

      if (reason) {
        reject(reason)
      } else {
        resolve()
      }
    }

    const options = { signal: events.signal }

    signal.addEventListener('abort', () => finish(signal.reason), options)
    video.addEventListener(
      'error',
      () => finish(new Error('Could not decode this video.')),
      options,
    )
    video.addEventListener('seeked', () => finish(), options)
    video.currentTime = time
  })
}

/**
 * Read the requested video interval at evenly spaced timestamps.
 * @param video - Loaded video element
 * @param plan - Validated sampling plan
 * @param start - Start time in seconds
 * @param signal - Cancellation signal
 * @param onProgress - Callback for completed frames
 * @returns Sampled images and clip duration
 */
export async function captureClip(
  video: HTMLVideoElement,
  plan: ReturnType<typeof planClip>,
  start: number,
  signal: AbortSignal,
  onProgress: (count: number) => void,
) {
  const { width, height, durationMs, count } = plan
  const images: ImageData[] = []

  for (let i = 0; i < count; i++) {
    await seek(video, start + (i * durationMs) / count / 1000, signal)
    const { pixels } = await readGifImage(video, { width, height })

    signal.throwIfAborted()
    images.push(new ImageData(pixels, width, height))
    onProgress(i + 1)
  }

  return {
    images,
    durationMs,
  }
}
