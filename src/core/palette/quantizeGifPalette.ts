import type { GifRgbaPixels } from '../../types/gif'
import type { GifColorOptions, GifPalette } from '../../types/palette'
import { resolveColorOptions } from '../../utils/validation'
import { splitColorBoxes } from './splitColorBoxes'

/**
 * Statistics for one partition of the occupied RGB565 histogram bins
 */
interface ColorBox {
  /**
   * Inclusive offset in the partitioned list of occupied bins
   */
  start: number
  /**
   * Exclusive offset in the partitioned list of occupied bins
   */
  end: number
  /**
   * Number of source pixels represented by the bins
   */
  count: number
  /**
   * Sum of red samples across the represented pixels
   */
  red: number
  /**
   * Sum of green samples across the represented pixels
   */
  green: number
  /**
   * Sum of blue samples across the represented pixels
   */
  blue: number
  /**
   * Channel selected for the next split, from red (0) to blue (2)
   */
  axis: 0 | 1 | 2
  /**
   * Mean sample value on the split axis
   */
  mean: number
  /**
   * Weighted squared deviation used to choose the next split. Zero marks an unsplittable box.
   */
  variance: number
}

/**
 * Builds a reusable exact-color scan for a single RGBA buffer without matte or alpha dithering
 * @returns A scanner that returns `undefined` if the colors and transparency exceed the palette budget
 */
function createExactPaletteFinder() {
  const exactKeys = new Int32Array(1024)
  const exactColors = new Uint8Array(256 * 3)

  return (
    pixels: GifRgbaPixels,
    maxColors: number,
    threshold: number,
  ): GifPalette | undefined => {
    exactKeys.fill(-1)
    let size = 0
    let transparent = false
    let previous = -1

    function visit(stride: number): boolean {
      for (let offset = 0; offset < pixels.length; offset += stride) {
        if (pixels[offset + 3]! < threshold) {
          if (!transparent) {
            transparent = true

            if (size === maxColors) {
              return false
            }
          }

          continue
        }

        const red = pixels[offset]!
        const green = pixels[offset + 1]!
        const blue = pixels[offset + 2]!
        const key = (red << 16) | (green << 8) | blue

        if (key === previous) {
          continue
        }

        previous = key
        let slot = Math.imul(key, 0x9e3779b1) >>> 22

        while (exactKeys[slot] !== -1 && exactKeys[slot] !== key) {
          slot = (slot + 1) & 1023
        }

        if (exactKeys[slot] === key) {
          continue
        }

        if (size + Number(transparent) === maxColors) {
          return false
        }

        exactKeys[slot] = key
        const entry = size++ * 3

        exactColors[entry] = red
        exactColors[entry + 1] = green
        exactColors[entry + 2] = blue
      }

      return true
    }

    // A sparse pass quickly rules out photographs before we scan the complete image.
    // Align the sampling stride to the four RGBA channels so each sample starts on a pixel.
    const stride = Math.floor(pixels.length / 4096) & ~3

    if ((stride > 4 && !visit(stride)) || !visit(4)) {
      return
    }

    const colors = exactColors.slice(
      0,
      Math.max(3, (size + Number(transparent)) * 3),
    )

    if (transparent) {
      colors.fill(0, size * 3)

      return {
        colors,
        transparentIndex: size,
      }
    }

    return {
      colors,
    }
  }
}

/**
 * Creates a quantizer that reuses histogram buffers across calls
 * @param format - RGB histogram channel precision
 * @returns A quantizer for RGBA buffers and resolved color settings
 *
 * @example
 *
 * ```typescript
 * const quantize = createPaletteQuantizer()
 * const palette = quantize(Uint8Array.of(255, 0, 0, 255), resolveColorOptions({}))
 * console.log([...palette.colors]) // => [255, 0, 0]
 * ```
 */
export function createPaletteQuantizer(format: 'rgb565' | 'rgb444' = 'rgb565') {
  // The 16-bit RGB565 key addresses 65536 bins. Sums preserve the original 8-bit samples.
  const rgb444 = format === 'rgb444'
  const bins = rgb444 ? 4096 : 65536
  const counts = new Float64Array(bins)
  const sums = [
    new Float64Array(bins),
    new Float64Array(bins),
    new Float64Array(bins),
  ] as const
  const keys = new Uint16Array(bins)
  const firstColors = new Uint32Array(bins)
  const [reds, greens, blues] = sums
  const findExactPalette = createExactPaletteFinder()

  function measure(start: number, end: number): ColorBox {
    let count = 0
    let red = 0
    let green = 0
    let blue = 0
    let redSquares = 0
    let greenSquares = 0
    let blueSquares = 0

    for (let index = start; index < end; index++) {
      const key = keys[index]!
      const weight = counts[key]!
      const r = reds[key]!
      const g = greens[key]!
      const b = blues[key]!

      count += weight
      red += r
      green += g
      blue += b
      redSquares += (r * r) / weight
      greenSquares += (g * g) / weight
      blueSquares += (b * b) / weight
    }

    const redVariance = 2 * (redSquares - (red * red) / count)
    const greenVariance = 3 * (greenSquares - (green * green) / count)
    const blueVariance = blueSquares - (blue * blue) / count
    const axis =
      greenVariance >= redVariance && greenVariance >= blueVariance
        ? 1
        : redVariance >= blueVariance
          ? 0
          : 2

    return {
      start,
      end,
      count,
      red,
      green,
      blue,
      axis,
      mean: (axis === 0 ? red : axis === 1 ? green : blue) / count,
      variance:
        end - start > 1
          ? Math.max(redVariance, greenVariance, blueVariance, 0)
          : 0,
    }
  }

  return (
    source: GifRgbaPixels | Iterable<GifRgbaPixels>,
    options: ReturnType<typeof resolveColorOptions>,
  ): GifPalette => {
    const { alphaThreshold, alphaDither, matte, maxColors } = options
    let size = 0
    let hasTransparency = false
    let collidingColors: Set<number> | undefined

    if (
      ArrayBuffer.isView(source) &&
      source.length % 4 === 0 &&
      alphaDither === 'none' &&
      !matte
    ) {
      const exact = findExactPalette(source, maxColors, alphaThreshold)

      if (exact) {
        return exact
      }
    }

    const frames = ArrayBuffer.isView(source) ? [source] : source

    try {
      for (const pixels of frames) {
        if (pixels.length % 4 !== 0) {
          throw new RangeError('RGBA pixels must contain four bytes per pixel')
        }

        for (let index = 0; index < pixels.length; index += 4) {
          const alpha = pixels[index + 3]!

          if (alpha < alphaThreshold) {
            hasTransparency = true

            if (alpha === 0 || alphaDither === 'none') {
              continue
            }
          }

          if (
            alphaDither !== 'none' &&
            alpha > 0 &&
            alpha < 255 &&
            alphaThreshold > 0
          ) {
            hasTransparency = true
          }

          let red = pixels[index]!
          let green = pixels[index + 1]!
          let blue = pixels[index + 2]!

          if (matte && alpha !== 255) {
            red = flattenChannel(red, alpha, matte[0])
            green = flattenChannel(green, alpha, matte[1])
            blue = flattenChannel(blue, alpha, matte[2])
          }

          const key = rgb444
            ? ((red & 240) << 4) | (green & 240) | (blue >>> 4)
            : ((red & 248) << 8) | ((green & 252) << 3) | (blue >>> 3)
          const count = counts[key]!

          if (count === 0) {
            keys[size++] = key
            firstColors[key] = (red << 16) | (green << 8) | blue
            reds[key] = red
            greens[key] = green
            blues[key] = blue
          } else {
            reds[key]! += red
            greens[key]! += green
            blues[key]! += blue

            // Keep distinct colors in the same bin while an exact palette can still fit.
            if (
              size <= maxColors &&
              (collidingColors?.size ?? 0) <= maxColors
            ) {
              const rgb = (red << 16) | (green << 8) | blue

              if (rgb !== firstColors[key]) {
                ;(collidingColors ??= new Set()).add(rgb)
              }
            }
          }

          counts[key] = count + 1
        }
      }

      const reserved = hasTransparency ? 1 : 0
      const capacity = maxColors - reserved

      if (size + (collidingColors?.size ?? 0) <= capacity) {
        const colors = new Uint8Array(
          Math.max(1, size + (collidingColors?.size ?? 0) + reserved) * 3,
        )
        let offset = reserved * 3

        function append(rgb: number) {
          colors[offset++] = rgb >>> 16
          colors[offset++] = rgb >>> 8
          colors[offset++] = rgb
        }

        for (let index = 0; index < size; index++) {
          append(firstColors[keys[index]!]!)
        }

        if (collidingColors) {
          for (const rgb of collidingColors) {
            append(rgb)
          }
        }

        return hasTransparency ? { colors, transparentIndex: 0 } : { colors }
      }

      const boxes = splitColorBoxes(keys, size, counts, sums, capacity, measure)
      const colors = new Uint8Array((boxes.length + reserved) * 3)

      for (const [index, box] of boxes.entries()) {
        const offset = (index + reserved) * 3

        colors[offset] = Math.round(box.red / box.count)
        colors[offset + 1] = Math.round(box.green / box.count)
        colors[offset + 2] = Math.round(box.blue / box.count)
      }

      return hasTransparency ? { colors, transparentIndex: 0 } : { colors }
    } finally {
      // Reset only the bins touched by this job, including after a failed input iteration.
      for (let index = 0; index < size; index++) {
        counts[keys[index]!] = 0
      }
    }
  }
}

/**
 * Composites one foreground channel over an opaque matte
 * @param channel - Foreground sample from 0 to 255
 * @param alpha - Foreground opacity from 0 to 255
 * @param matte - Background sample from 0 to 255
 * @returns The composited sample rounded to an integer
 *
 * @example
 *
 * ```typescript
 * console.log(flattenChannel(255, 128, 0)) // => 128
 * ```
 */
export function flattenChannel(
  channel: number,
  alpha: number,
  matte: number,
): number {
  return Math.round((channel * alpha + matte * (255 - alpha)) / 255)
}

/**
 * Builds a GIF palette from one RGBA buffer or a sequence of buffers
 * @param source - Tightly packed RGBA pixels. Iterable buffers can be reused once each iteration advances.
 * @param options - Palette size, alpha handling and matte settings
 * @returns Owned RGB triplets with a reserved transparent entry when needed
 *
 * @example
 *
 * ```typescript
 * import { quantizeGifPalette } from '@ntnyq/gifkit/palette'
 *
 * const pixels = Uint8Array.of(255, 0, 0, 255, 0, 0, 0, 0)
 * const palette = quantizeGifPalette(pixels, { maxColors: 2 })
 * console.log(palette.colors.length / 3, palette.transparentIndex) // => 2 1
 * ```
 */
export function quantizeGifPalette(
  source: GifRgbaPixels | Iterable<GifRgbaPixels>,
  options: GifColorOptions = {},
): GifPalette {
  return createPaletteQuantizer()(source, resolveColorOptions(options))
}
