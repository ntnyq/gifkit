import { GIF_WORD_MAX } from '../constants/gifFormat'

/**
 * Carries the rounding error between frames so the sum of GIF delays tracks the requested duration
 * @returns A stateful converter from milliseconds to GIF centiseconds. Omitted delays use 0 ms.
 *
 * @example
 *
 * ```typescript
 * const nextDelay = createFrameDelay()
 * console.log([nextDelay(16), nextDelay(16), nextDelay(16)]) // => [2, 1, 2]
 * ```
 */
export function createFrameDelay() {
  let remainder = 0

  return (delayMs = 0) => {
    // The unsigned 16-bit delay field stores units of 10 ms.
    if (
      !Number.isFinite(delayMs) ||
      delayMs < 0 ||
      delayMs > GIF_WORD_MAX * 10
    ) {
      throw new RangeError('delayMs must be between 0 and 655350')
    }

    const duration = remainder + delayMs
    const rounded = Math.round(duration / 10)

    remainder = duration - rounded * 10

    return rounded || 0
  }
}
