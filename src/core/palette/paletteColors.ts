import type { GifBytes, GifRgbaPixels } from '../../types/gif'
import type {
  PaletteColor,
  PaletteFormat,
  PrequantizeOptions,
} from '../../types/palette'
import { checkInteger } from '../../utils/validation'
import { createColorSearch } from './createColorSearch'

/**
 * Scores a source pixel against a palette entry. Lower scores are closer,
 * and equal scores keep the first matching entry in palette order.
 */
type ColorDistance = (pixel: PaletteColor, color: PaletteColor) => number

/**
 * Measures color difference for RGB matching and palette snapping.
 * @param pixel - Source RGB or RGBA color
 * @param color - Candidate palette entry
 * @returns Squared Euclidean distance over the three RGB channels
 */
function rgbDistance(pixel: PaletteColor, color: PaletteColor): number {
  return (
    (pixel[0] - color[0]) ** 2 +
    (pixel[1] - color[1]) ** 2 +
    (pixel[2] - color[2]) ** 2
  )
}

/**
 * Treats a missing alpha channel as fully opaque in either color.
 * @param pixel - Source RGB or RGBA color
 * @param color - Candidate palette entry
 * @returns Squared Euclidean distance over all four RGBA channels
 */
function colorDistance(pixel: PaletteColor, color: PaletteColor): number {
  return (
    rgbDistance(pixel, color) + ((pixel[3] ?? 255) - (color[3] ?? 255)) ** 2
  )
}

/**
 * Rounds a channel to the nearest multiple of the requested step.
 * @param byte - Original 8-bit channel value
 * @param step - Rounding interval from 0 to 255. Zero and one preserve the value.
 * @returns Rounded channel capped at 255
 */
function roundChannel(byte: number, step: number): number {
  return step > 1 ? Math.min(255, Math.round(byte / step) * step) : byte
}

/**
 * Finds the closest palette entry and its squared distance by default.
 * @param palette - Colors in palette order
 * @param pixel - Color to match
 * @param distance - Scoring function. Defaults to squared RGBA distance with missing alpha set to 255.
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
 * @param distance - Scoring function. Defaults to squared RGBA distance with missing alpha set to 255.
 * @returns The lowest index at the minimum distance, or `-1` for an empty palette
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
 * @template Color - Tuple type preserved from the supplied palette
 * @param palette - Colors in palette order
 * @param pixel - Color to match
 * @param distance - Scoring function. Defaults to squared RGBA distance with missing alpha set to 255.
 * @returns The first entry at the minimum distance, or `undefined` for an empty palette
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
 * Packs the RGB channels for the byte-based search while preserving palette order.
 * @param palette - Standalone colors whose alpha channels are ignored
 * @returns Packed triplets, or `undefined` if byte conversion would change any RGB value
 */
function packRgb(palette: readonly PaletteColor[]): Uint8Array | undefined {
  const colors = new Uint8Array(palette.length * 3)
  let offset = 0

  for (const color of palette) {
    for (let channel = 0; channel < 3; channel++) {
      const value = color[channel]!

      colors[offset] = value

      // Preserve the original distance calculation for non-byte channels.
      if (colors[offset] !== value) {
        return
      }

      offset++
    }
  }

  return colors
}

/**
 * Maps RGBA pixels to a standalone RGB or RGBA palette by squared Euclidean distance.
 * @param pixels - Tightly packed RGBA bytes
 * @param palette - One to 256 entries. Every entry must include alpha for `'rgba4444'`.
 * @param format - Defaults to `'rgb565'`. Only `'rgba4444'` includes alpha in the distance.
 * @returns Owned indices in pixel order, with ties resolved to the lowest index
 * @throws {RangeError} If the format, palette size, channel count or pixel length is invalid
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
  // Read RGBA in byte order even when the view starts at an unaligned offset.
  const view = new DataView(pixels.buffer, pixels.byteOffset, pixels.byteLength)
  // Alpha occupies the low byte. Force it to 255 for a shared RGB cache key.
  const alphaMask = hasAlpha ? 0 : 255
  const keys = new Int32Array(65536)
  // Store index + 1 so zero marks an unused slot and index 255 fits as 256.
  const matches = new Uint16Array(keys.length)
  // For fewer than eight entries a direct scan avoids the search table setup.
  const useRgbSearch = !hasAlpha && palette.length >= 8
  let occupied = 0
  let search: ReturnType<typeof createColorSearch> | undefined

  for (
    let index = 0, offset = 0;
    index < indices.length;
    index++, offset += 4
  ) {
    const key = view.getInt32(offset) | alphaMask
    const slot = Math.imul(key, 0x9e3779b1) >>> 16
    const cached = matches[slot]!

    if (cached && keys[slot] === key) {
      indices[index] = cached - 1
      continue
    }

    // Keep the direct scan for low-color inputs. Once there are as many
    // distinct cache slots as coarse cells, amortize the RGB search tables.
    if (useRgbSearch && !cached && ++occupied === 1024) {
      const colors = packRgb(palette)

      if (colors) {
        search = createColorSearch('rgb')
        search.reset({ colors })
      }
    }

    const red = key >>> 24
    const green = (key >>> 16) & 255
    const blue = (key >>> 8) & 255
    const alpha = key & 255
    let entry = -1

    if (search) {
      entry = search.findNearest(red, green, blue)
    } else {
      let best = Infinity

      for (let i = 0; i < palette.length; i++) {
        const color = palette[i]!
        const dr = red - color[0]
        const dg = green - color[1]
        const db = blue - color[2]
        const da = hasAlpha ? alpha - (color[3] ?? 255) : 0
        const error = dr * dr + dg * dg + db * db + da * da

        if (error < best) {
          entry = i
          best = error
        }
      }
    }

    keys[slot] = key
    matches[slot] = entry + 1
    indices[index] = entry
  }

  return indices
}

/**
 * Replaces nearby entries in a palette with copies of the requested colors.
 * @param palette - Palette to update in place
 * @param colors - Colors to snap to the nearest palette entries by RGB distance
 * @param threshold - Inclusive maximum Euclidean RGB distance. Defaults to 5.
 * @throws {RangeError} If the threshold is negative or nonfinite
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
) {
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
 * @param options - RGB and alpha steps default to 5 and 10. Binary alpha is
 *   disabled by default. Set `oneBitAlpha` to `true` for a cutoff of 127 after rounding.
 * @throws {RangeError} If the pixel length is not a multiple of four or a
 *   numeric option is not an integer from 0 to 255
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
) {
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
