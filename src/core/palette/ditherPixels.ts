import type { GifDither, GifSize } from '../../types/gif'

/**
 * Error diffusion kernels. Each neighbor gives column and row offsets in
 * pixels and an integer weight. Its share of the error is the weight divided
 * by the kernel's divisor.
 */
const KERNELS = {
  /**
   * Diffuses the full error across four neighbors in the current and next rows
   */
  'floyd-steinberg': {
    divisor: 16,
    neighbors: [
      [1, 0, 7],
      [-1, 1, 3],
      [0, 1, 5],
      [1, 1, 1],
    ],
  },
  /**
   * Diffuses six eighths of the error across six neighbors in up to three rows
   */
  atkinson: {
    divisor: 8,
    neighbors: [
      [1, 0, 1],
      [2, 0, 1],
      [-1, 1, 1],
      [0, 1, 1],
      [1, 1, 1],
      [0, 2, 1],
    ],
  },
  /**
   * Diffuses the full error across twelve neighbors in up to three rows
   */
  stucki: {
    divisor: 42,
    neighbors: [
      [1, 0, 8],
      [2, 0, 4],
      [-2, 1, 2],
      [-1, 1, 4],
      [0, 1, 8],
      [1, 1, 4],
      [2, 1, 2],
      [-2, 2, 1],
      [-1, 2, 2],
      [0, 2, 4],
      [1, 2, 2],
      [2, 2, 1],
    ],
  },
} as const

/**
 * Creates rolling error storage for left-to-right, top-to-bottom pixel processing
 * @param algorithm - Error diffusion kernel, or `'none'` to disable diffusion
 * @param size - Image dimensions. The width sets the number of pixels per row.
 * @param channels - Independent samples per pixel, one for alpha or three for RGB
 * @returns Operations to consume and distribute per-channel error, or `undefined` when disabled
 *
 * @example
 *
 * ```typescript
 * const dither = createDither('floyd-steinberg', { width: 2, height: 1 }, 1)
 * dither?.spread(0, 0, 0, 16)
 * console.log(dither?.apply(1, 0, 0, 100)) // => 107
 * ```
 */
export function createDither(
  algorithm: GifDither,
  { width }: GifSize,
  channels: number,
) {
  if (algorithm === 'none') {
    return
  }

  const { divisor, neighbors } = KERNELS[algorithm]
  // Two padding pixels on either side absorb off-image writes. Only real
  // pixels are read, and rows beyond the bottom are never consumed.
  const stride = (width + 4) * channels
  const errors = new Float32Array(stride * 3)
  // Kernels reach at most two rows ahead. Precompute offsets for each of
  // the three possible current rows, including the two left padding pixels.
  const offsets = [0, 1, 2].map(row =>
    neighbors.map(
      ([dx, dy]) => ((row + dy) % 3) * stride + (dx + 2) * channels,
    ),
  )
  const weights = neighbors.map(([, , weight]) => weight)

  return {
    /**
     * Consumes the accumulated error and clamps the adjusted sample to an 8-bit channel
     * @param x - Zero-based pixel column
     * @param y - Zero-based pixel row
     * @param channel - Zero-based channel index
     * @param value - Original 8-bit sample
     * @returns The adjusted sample, rounded and clamped to 0 through 255
     */
    apply(x: number, y: number, channel: number, value: number) {
      const index = (y % 3) * stride + (x + 2) * channels + channel
      const adjusted = Math.max(
        0,
        Math.min(255, Math.round(value + errors[index]!)),
      )

      errors[index] = 0

      return adjusted
    },
    /**
     * Adds weighted error to future samples. Writes outside the image
     * land in padding or rows that will no longer be read.
     * @param x - Zero-based source column
     * @param y - Zero-based source row
     * @param channel - Zero-based channel index
     * @param error - Adjusted sample minus its quantized value
     */
    spread(x: number, y: number, channel: number, error: number) {
      const step = error / divisor
      const row = offsets[y % 3]!
      const start = x * channels + channel

      for (let i = 0; i < row.length; i++) {
        errors[start + row[i]!]! += step * weights[i]!
      }
    },
  }
}
