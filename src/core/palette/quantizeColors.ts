import type { GifRgbaPixels } from '../../types/gif'
import type {
  PaletteColor,
  QuantizeOptions,
  RgbaColor,
} from '../../types/palette'
import { checkInteger, resolveColorOptions } from '../../utils/validation'
import { createPaletteQuantizer } from './quantizeGifPalette'
import { splitColorBoxes } from './splitColorBoxes'

function quantizeRgba(pixels: GifRgbaPixels, maxColors: number): RgbaColor[] {
  const bins = 65536
  const counts = new Float64Array(bins)
  const sums = Array.from({ length: 4 }, () => new Float64Array(bins))
  const keys = new Uint16Array(bins)
  let size = 0

  for (let offset = 0; offset < pixels.length; offset += 4) {
    const red = pixels[offset]!
    const green = pixels[offset + 1]!
    const blue = pixels[offset + 2]!
    const alpha = pixels[offset + 3]!
    const key =
      ((red & 240) << 8) | ((green & 240) << 4) | (blue & 240) | (alpha >>> 4)

    if (counts[key] === 0) {
      keys[size++] = key
    }

    counts[key]!++
    sums[0]![key]! += red
    sums[1]![key]! += green
    sums[2]![key]! += blue
    sums[3]![key]! += alpha
  }

  function measure(start: number, end: number) {
    let count = 0

    for (let index = start; index < end; index++) {
      count += counts[keys[index]!]!
    }

    let axis = 0
    let variance = 0
    const means = sums.map((channel, channelIndex) => {
      let sum = 0
      let squares = 0

      for (let index = start; index < end; index++) {
        const key = keys[index]!
        const value = channel[key]!

        sum += value
        squares += (value * value) / counts[key]!
      }

      const spread = squares - (sum * sum) / count

      if (spread > variance) {
        variance = spread
        axis = channelIndex
      }

      return sum / count
    })

    return {
      start,
      end,
      axis,
      variance,
      mean: means[axis]!,
      means,
    }
  }

  return splitColorBoxes(keys, size, counts, sums, maxColors, measure).map(
    ({ means: [red, green, blue, alpha] }) => [
      Math.round(red!),
      Math.round(green!),
      Math.round(blue!),
      Math.round(alpha!),
    ],
  )
}

/**
 * Reduces RGBA pixels to a standalone RGB or RGBA palette.
 * @param pixels - Tightly packed RGBA bytes
 * @param maxColors - Maximum number of colors, from 1 to 256
 * @param options - Histogram format and optional output alpha controls
 * @returns Color tuples in palette order. RGBA entries can retain multiple alpha values.
 *
 * @example
 * ```typescript
 * import { quantize } from '@ntnyq/gifkit/palette'
 * const colors = quantize(Uint8Array.of(200, 0, 0, 128), 1, { format: 'rgba4444' })
 * console.log(colors) // => [[200, 0, 0, 128]]
 * ```
 */
export function quantize(
  pixels: GifRgbaPixels,
  maxColors: number,
  options: QuantizeOptions = {},
): PaletteColor[] {
  const {
    format = 'rgb565',
    oneBitAlpha = false,
    clearAlpha = true,
    clearAlphaThreshold = 0,
    clearAlphaColor = 0,
  } = options

  checkInteger(maxColors, 1, 256, 'maxColors')

  if (pixels.length % 4 !== 0) {
    throw new RangeError('RGBA pixels must contain four bytes per pixel')
  }

  if (format === 'rgb444' || format === 'rgb565') {
    if (pixels.length === 0) {
      return []
    }

    const settings = resolveColorOptions({ alphaThreshold: 0 })
    const { colors } = createPaletteQuantizer(format)(pixels, {
      ...settings,
      maxColors,
    })

    return Array.from({ length: colors.length / 3 }, (_, index) => {
      const offset = index * 3

      return [colors[offset]!, colors[offset + 1]!, colors[offset + 2]!]
    })
  }

  if (format !== 'rgba4444') {
    throw new RangeError(`Unknown palette format: ${format}`)
  }

  const cutoff = oneBitAlpha === true ? 127 : oneBitAlpha

  if (cutoff !== false) {
    checkInteger(cutoff, 0, 255, 'oneBitAlpha')
  }

  checkInteger(clearAlphaThreshold, 0, 255, 'clearAlphaThreshold')
  checkInteger(clearAlphaColor, 0, 255, 'clearAlphaColor')

  if (pixels.length === 0) {
    return []
  }

  const palette: RgbaColor[] = []
  const seen = new Set<number>()

  for (let [red, green, blue, alpha] of quantizeRgba(pixels, maxColors)) {
    if (cutoff !== false) {
      alpha = alpha <= cutoff ? 0 : 255
    }

    if (clearAlpha && alpha <= clearAlphaThreshold) {
      red = green = blue = clearAlphaColor
      alpha = 0
    }

    const key = (red << 24) | (green << 16) | (blue << 8) | alpha

    if (!seen.has(key)) {
      seen.add(key)
      palette.push([red, green, blue, alpha])
    }
  }

  return palette
}
