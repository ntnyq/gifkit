import { GIF_WORD_MAX } from '../constants/gifFormat'
import type { GifRect, GifSize } from '../types/gif'
import type { GifColorOptions, GifPalette } from '../types/palette'

/**
 * Validates an integer against inclusive bounds
 *
 * @example
 *   ;```typescript
 *   checkInteger(255, 0, 255, 'channel') // returns normally
 *   ```
 *
 * @param value - Number to validate
 * @param min - Inclusive lower bound
 * @param max - Inclusive upper bound
 * @param name - Field name used in the error message
 * @throws {RangeError} If the value is outside the bounds or is not an integer
 */
export function checkInteger(
  value: number,
  min: number,
  max: number,
  name: string,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer between ${min} and ${max}`)
  }
}

/**
 * Validates GIF dimensions and returns their area
 *
 * @example
 *   ;```typescript
 *   console.log(gifArea({ width: 3, height: 2 })) // => 6
 *   ```
 *
 * @param size - Width and height in pixels, each from 1 to 65535
 * @returns Number of pixels
 */
export function gifArea(size: GifSize): number {
  const { width, height } = size

  checkInteger(width, 1, GIF_WORD_MAX, 'width')
  checkInteger(height, 1, GIF_WORD_MAX, 'height')

  return width * height
}

/**
 * Validates that an encoded frame fits inside the logical canvas
 *
 * @example
 *   ;```typescript
 *   checkGifRect(
 *     { left: 1, top: 0, width: 1, height: 1 },
 *     { width: 2, height: 1 },
 *   )
 *   // The frame covers the rightmost pixel.
 *   ```
 *
 * @param rect - Frame offset and dimensions in pixels
 * @param canvas - Logical canvas dimensions in pixels
 */
export function checkGifRect(rect: GifRect, canvas: GifSize): void {
  gifArea(rect)
  checkInteger(rect.left, 0, canvas.width - rect.width, 'left')
  checkInteger(rect.top, 0, canvas.height - rect.height, 'top')
}

/**
 * Validates a packed RGB table and its optional transparent entry
 *
 * @example
 *   ;```typescript
 *   console.log(paletteSize({ colors: Uint8Array.of(255, 0, 0) })) // => 1
 *   ```
 *
 * @param palette - Color table containing 1 to 256 RGB triplets
 * @returns Number of actual table entries before GIF padding
 */
export function paletteSize(palette: GifPalette): number {
  const size = palette.colors.length / 3

  checkInteger(size, 1, 256, 'palette size')

  if (palette.transparentIndex !== undefined) {
    checkInteger(
      palette.transparentIndex,
      0,
      size - 1,
      'palette transparentIndex',
    )
  }

  return size
}

/**
 * Resolves defaults and validates palette and dithering settings
 *
 * @example
 *   ;```typescript
 *   const settings = resolveColorOptions({ maxColors: 32 })
 *   console.log(settings.maxColors, settings.alphaThreshold) // => 32 128
 *   ```
 *
 * @param options - Overrides for quantization and palette mapping
 * @returns Settings with explicit thresholds, palette size and dither modes
 */
export function resolveColorOptions(options: GifColorOptions) {
  const {
    alphaThreshold = 128,
    maxColors = 256,
    matte,
    premultipliedAlpha,
    tint,
    colorDither = 'none',
    alphaDither = 'none',
  } = options

  checkInteger(maxColors, 2, 256, 'maxColors')
  checkInteger(alphaThreshold, 0, 255, 'alphaThreshold')

  if (
    premultipliedAlpha !== undefined &&
    typeof premultipliedAlpha !== 'boolean'
  ) {
    throw new TypeError('premultipliedAlpha must be a boolean')
  }

  for (const [name, color] of [
    ['matte', matte],
    ['tint', tint],
  ] as const) {
    if (color !== undefined) {
      if (color.length !== 3) {
        throw new RangeError(`${name} must contain three RGB channels`)
      }

      for (const channel of color) {
        checkInteger(channel, 0, 255, `${name} channel`)
      }
    }
  }

  for (const dither of [colorDither, alphaDither]) {
    if (
      dither !== 'none' &&
      dither !== 'floyd-steinberg' &&
      dither !== 'atkinson' &&
      dither !== 'stucki'
    ) {
      throw new RangeError(`Unknown GIF dithering algorithm: ${dither}`)
    }
  }

  const background = premultipliedAlpha
    ? undefined
    : (tint ??
      matte ??
      (premultipliedAlpha === false ? ([255, 255, 255] as const) : undefined))

  return {
    alphaThreshold,
    maxColors,
    matte: background,
    colorDither,
    alphaDither,
  }
}
