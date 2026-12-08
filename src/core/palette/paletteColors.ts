import type { GifBytes, GifRgbaPixels } from '../../types/gif'
import type {
  PaletteColor,
  PaletteFormat,
  PrequantizeOptions,
} from '../../types/palette'
import { checkInteger } from '../../utils/validation'

type ColorDistance = (pixel: PaletteColor, color: PaletteColor) => number

function rgbDistance(pixel: PaletteColor, color: PaletteColor): number {
  return (
    (pixel[0] - color[0]) ** 2 +
    (pixel[1] - color[1]) ** 2 +
    (pixel[2] - color[2]) ** 2
  )
}

function colorDistance(pixel: PaletteColor, color: PaletteColor): number {
  return (
    rgbDistance(pixel, color) + ((pixel[3] ?? 255) - (color[3] ?? 255)) ** 2
  )
}

function roundChannel(byte: number, step: number): number {
  return step > 1 ? Math.min(255, Math.round(byte / step) * step) : byte
}

/**
 * Finds the closest palette entry and its squared distance by default.
 * @param palette - Colors in palette order
 * @param pixel - Color to match
 * @param distance - Optional distance function
 * @returns The first best index and distance, or `[-1, Infinity]` for an empty palette
 *
 * @example
 * ```typescript
 * import { nearestColorIndexWithDistance } from '@ntnyq/gifkit/palette'
 * console.log(nearestColorIndexWithDistance([[0, 0, 0]], [2, 0, 0])) // => [0, 4]
 * ```
 */
export function nearestColorIndexWithDistance(
  palette: readonly PaletteColor[],
  pixel: PaletteColor,
  distance: ColorDistance = colorDistance,
): [index: number, distance: number] {
  let bestIndex = -1
  let bestDistance = Infinity

  for (let index = 0; index < palette.length; index++) {
    const candidate = distance(pixel, palette[index]!)

    if (candidate < bestDistance) {
      bestIndex = index
      bestDistance = candidate
    }
  }

  return [bestIndex, bestDistance]
}

/**
 * Finds the index of the closest palette entry.
 * @param palette - Colors in palette order
 * @param pixel - Color to match
 * @param distance - Optional distance function
 * @returns The index, or -1 for an empty palette
 *
 * @example
 * ```typescript
 * import { nearestColorIndex } from '@ntnyq/gifkit/palette'
 * console.log(nearestColorIndex([[0, 0, 0], [255, 0, 0]], [240, 0, 0])) // => 1
 * ```
 */
export function nearestColorIndex(
  palette: readonly PaletteColor[],
  pixel: PaletteColor,
  distance?: ColorDistance,
): number {
  return nearestColorIndexWithDistance(palette, pixel, distance)[0]
}

/**
 * Returns the closest palette entry.
 * @param palette - Colors in palette order
 * @param pixel - Color to match
 * @param distance - Optional distance function
 * @returns The matching palette entry, or `undefined` for an empty palette
 *
 * @example
 * ```typescript
 * import { nearestColor } from '@ntnyq/gifkit/palette'
 * console.log(nearestColor([[0, 0, 0], [255, 0, 0]], [240, 0, 0])) // => [255, 0, 0]
 * ```
 */
export function nearestColor<Color extends PaletteColor>(
  palette: readonly Color[],
  pixel: PaletteColor,
  distance?: ColorDistance,
): Color | undefined {
  return palette[nearestColorIndex(palette, pixel, distance)]
}

/**
 * Maps RGBA pixels to a standalone RGB or RGBA palette by squared Euclidean distance.
 * @param pixels - Tightly packed RGBA bytes
 * @param palette - One to 256 palette entries
 * @param format - RGBA4444 includes alpha in the distance. RGB formats use RGB only.
 * @returns One owned palette index per source pixel
 *
 * @example
 * ```typescript
 * import { applyPalette } from '@ntnyq/gifkit/palette'
 * console.log([...applyPalette(Uint8Array.of(240, 0, 0, 255), [[0, 0, 0], [255, 0, 0]])]) // => [1]
 * ```
 */
export function applyPalette(
  pixels: GifRgbaPixels,
  palette: readonly PaletteColor[],
  format: PaletteFormat = 'rgb565',
): GifBytes {
  const hasAlpha = format === 'rgba4444'

  if (!hasAlpha && format !== 'rgb444' && format !== 'rgb565') {
    throw new RangeError(`Unknown palette format: ${format}`)
  }

  checkInteger(palette.length, 1, 256, 'palette size')

  if (hasAlpha && palette.some(color => color.length !== 4)) {
    throw new RangeError(
      'rgba4444 mapping requires four-channel palette colors',
    )
  }

  if (pixels.length % 4 !== 0) {
    throw new RangeError('RGBA pixels must contain four bytes per pixel')
  }

  const indices = new Uint8Array(pixels.length / 4)
  const keys = new Uint32Array(65536)
  const matches = new Uint16Array(keys.length)
  const distance = hasAlpha ? colorDistance : rgbDistance

  for (
    let index = 0, offset = 0;
    index < indices.length;
    index++, offset += 4
  ) {
    const red = pixels[offset]!
    const green = pixels[offset + 1]!
    const blue = pixels[offset + 2]!
    const alpha = hasAlpha ? pixels[offset + 3]! : 255
    const key = ((red << 24) | (green << 16) | (blue << 8) | alpha) >>> 0
    const slot = Math.imul(key, 0x9e3779b1) >>> 16

    if (!matches[slot] || keys[slot] !== key) {
      keys[slot] = key
      matches[slot] =
        nearestColorIndex(palette, [red, green, blue, alpha], distance) + 1
    }

    indices[index] = matches[slot]! - 1
  }

  return indices
}

/**
 * Replaces nearby entries in a palette with copies of the requested colors.
 * @param palette - Palette to update in place
 * @param colors - Colors to snap to the nearest palette entries by RGB distance
 * @param threshold - Maximum Euclidean RGB distance to replace an entry
 *
 * @example
 * ```typescript
 * import { snapColorsToPalette } from '@ntnyq/gifkit/palette'
 * const palette: [number, number, number][] = [[0, 0, 0], [255, 0, 0]]
 * snapColorsToPalette(palette, [[250, 0, 0]])
 * console.log(palette[1]) // => [250, 0, 0]
 * ```
 */
export function snapColorsToPalette(
  palette: PaletteColor[],
  colors: readonly PaletteColor[],
  threshold = 5,
): void {
  if (!Number.isFinite(threshold) || threshold < 0) {
    throw new RangeError('threshold must be a nonnegative finite distance')
  }

  const squaredThreshold = threshold ** 2

  for (const color of colors) {
    const [index, distance] = nearestColorIndexWithDistance(
      palette,
      color,
      rgbDistance,
    )
    const existing = palette[index]

    if (existing && distance > 0 && distance <= squaredThreshold) {
      const [red, green, blue, alpha = 255] = color

      palette[index] =
        existing.length === 4 ? [red, green, blue, alpha] : [red, green, blue]
    }
  }
}

/**
 * Rounds channels and optionally thresholds alpha in a source pixel buffer.
 * @param pixels - Tightly packed RGBA bytes to change in place
 * @param options - Channel rounding steps and optional one-bit alpha cutoff
 *
 * @example
 * ```typescript
 * import { prequantize } from '@ntnyq/gifkit/palette'
 * const pixels = Uint8Array.of(13, 15, 18, 140)
 * prequantize(pixels, { oneBitAlpha: true })
 * console.log([...pixels]) // => [15, 15, 20, 255]
 * ```
 */
export function prequantize(
  pixels: GifRgbaPixels,
  options: PrequantizeOptions = {},
): void {
  const { roundRGB = 5, roundAlpha = 10, oneBitAlpha = false } = options
  const cutoff = oneBitAlpha === true ? 127 : oneBitAlpha

  checkInteger(roundRGB, 0, 255, 'roundRGB')
  checkInteger(roundAlpha, 0, 255, 'roundAlpha')

  if (cutoff !== false) {
    checkInteger(cutoff, 0, 255, 'oneBitAlpha')
  }

  if (pixels.length % 4 !== 0) {
    throw new RangeError('RGBA pixels must contain four bytes per pixel')
  }

  for (let offset = 0; offset < pixels.length; offset += 4) {
    pixels[offset] = roundChannel(pixels[offset]!, roundRGB)
    pixels[offset + 1] = roundChannel(pixels[offset + 1]!, roundRGB)
    pixels[offset + 2] = roundChannel(pixels[offset + 2]!, roundRGB)
    const alpha = roundChannel(pixels[offset + 3]!, roundAlpha)

    pixels[offset + 3] = cutoff === false ? alpha : alpha <= cutoff ? 0 : 255
  }
}
