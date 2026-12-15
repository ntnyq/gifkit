import type { GifBytes, GifRgbaPixels, GifSize } from '../../types/gif'
import type { GifColorOptions, GifPalette } from '../../types/palette'
import {
  gifArea,
  paletteSize,
  resolveColorOptions,
} from '../../utils/validation'
import { createColorSearch } from './createColorSearch'
import { createDither } from './ditherPixels'
import { flattenChannel } from './quantizeGifPalette'

/**
 * Reuses exact RGB matches and candidate lists across frames with the same palette.
 * Pass a new palette object whenever its colors or transparent index change.
 * @returns A mapper that writes indices into the caller-provided output buffer
 *
 * @example
 *
 * ```typescript
 * const map = createPaletteMapper()
 * const pixels = Uint8Array.of(255, 0, 0, 255)
 * const palette = { colors: Uint8Array.of(255, 0, 0) }
 * const indices = new Uint8Array(1)
 * map(pixels, palette, { width: 1, height: 1 }, resolveColorOptions({}), indices)
 * console.log([...indices]) // => [0]
 * ```
 */
export function createPaletteMapper() {
  const cacheKeys = new Int32Array(32768)
  const cacheValues = new Uint8Array(32768)
  const search = createColorSearch('gif')
  let previousPalette: GifPalette | undefined

  /**
   * Reuses a cached match only when the full RGB key matches the requested color.
   * @param red - Red channel byte after any blending and dithering
   * @param green - Green channel byte after any blending and dithering
   * @param blue - Blue channel byte after any blending and dithering
   * @returns Index of the nearest opaque palette entry
   */
  function lookup(red: number, green: number, blue: number): number {
    const key = (red << 16) | (green << 8) | blue
    // The high 15 bits of the multiplicative hash address 32,768 slots.
    const slot = Math.imul(key, 0x9e3779b1) >>> 17

    if (cacheKeys[slot] === key) {
      return cacheValues[slot]!
    }

    const entry = search.findNearest(red, green, blue)

    cacheKeys[slot] = key
    cacheValues[slot] = entry

    return entry
  }

  return function map(
    pixels: GifRgbaPixels,
    palette: GifPalette,
    size: GifSize,
    settings: ReturnType<typeof resolveColorOptions>,
    output: GifBytes,
  ) {
    const { colors, transparentIndex } = palette
    const { width, height } = size
    const { alphaThreshold, alphaDither, colorDither, matte } = settings

    if (palette !== previousPalette) {
      // All 24-bit RGB keys are nonnegative, including black (zero).
      cacheKeys.fill(-1)

      for (const [key, offset] of search.reset(palette)) {
        const slot = Math.imul(key, 0x9e3779b1) >>> 17

        cacheKeys[slot] = key
        cacheValues[slot] = offset / 3
      }

      previousPalette = palette
    }

    /**
     * Checks for a reserved entry only when a pixel maps to transparency.
     * @returns The palette index to write for that pixel
     * @throws {RangeError} If the palette has no transparent index
     */
    function requireTransparentIndex(): number {
      if (transparentIndex === undefined) {
        throw new RangeError(
          'Transparent pixels require a transparent palette index',
        )
      }

      return transparentIndex
    }

    if (alphaDither === 'none' && colorDither === 'none' && !matte) {
      let lastKey = -1
      let lastColor = 0

      for (
        let index = 0, offset = 0;
        index < output.length;
        index++, offset += 4
      ) {
        if (pixels[offset + 3]! < alphaThreshold) {
          output[index] = requireTransparentIndex()
          continue
        }

        const red = pixels[offset]!
        const green = pixels[offset + 1]!
        const blue = pixels[offset + 2]!
        const key = (red << 16) | (green << 8) | blue

        if (key !== lastKey) {
          lastKey = key
          lastColor = lookup(red, green, blue)
        }

        output[index] = lastColor
      }

      return
    }

    const alphaErrors = createDither(alphaDither, size, 1)
    const colorErrors = createDither(colorDither, size, 3)

    for (let y = 0, index = 0; y < height; y++) {
      for (let x = 0; x < width; x++, index++) {
        const offset = index * 4
        const alpha = pixels[offset + 3]!
        const adjusted = alphaErrors?.apply(x, y, 0, alpha) ?? alpha
        const isTransparent =
          alphaThreshold > 0 &&
          (alpha === 0 || (alpha !== 255 && adjusted < alphaThreshold))

        if (alpha > 0 && alpha < 255 && alphaThreshold > 0) {
          alphaErrors?.spread(x, y, 0, adjusted - (isTransparent ? 0 : 255))
        }

        if (isTransparent) {
          output[index] = requireTransparentIndex()
          // Clear accumulated RGB error at transparent pixels without diffusing it.
          colorErrors?.apply(x, y, 0, 0)
          colorErrors?.apply(x, y, 1, 0)
          colorErrors?.apply(x, y, 2, 0)
          continue
        }

        let red = pixels[offset]!
        let green = pixels[offset + 1]!
        let blue = pixels[offset + 2]!

        if (matte && alpha !== 255) {
          red = flattenChannel(red, alpha, matte[0])
          green = flattenChannel(green, alpha, matte[1])
          blue = flattenChannel(blue, alpha, matte[2])
        }

        if (colorErrors) {
          red = colorErrors.apply(x, y, 0, red)
          green = colorErrors.apply(x, y, 1, green)
          blue = colorErrors.apply(x, y, 2, blue)
        }

        const color = lookup(red, green, blue)

        output[index] = color
        const rgb = color * 3

        colorErrors?.spread(x, y, 0, red - colors[rgb]!)
        colorErrors?.spread(x, y, 1, green - colors[rgb + 1]!)
        colorErrors?.spread(x, y, 2, blue - colors[rgb + 2]!)
      }
    }
  }
}

/**
 * Maps an RGBA image to its closest palette colors and optional transparent entry.
 * Opaque matches minimize squared RGB differences weighted by 2, 3 and 1.
 * Equal distances select the lowest opaque index.
 * @param pixels - Tightly packed RGBA data matching the supplied width and height
 * @param palette - Color table with a reserved index if any mapped pixels are transparent
 * @param options - Image dimensions and optional alpha, dithering and matte settings
 * @returns Owned palette indices in ordinary row order
 * @throws {RangeError} If the image, palette or color settings are out of range,
 *   or a pixel needs a transparent or opaque entry that the palette lacks
 * @throws {TypeError} If a supplied `premultipliedAlpha` value is not boolean
 *
 * @example
 *
 * ```typescript
 * import { mapGifPalette } from '@ntnyq/gifkit/palette'
 *
 * const pixels = Uint8Array.of(255, 0, 0, 255, 0, 0, 255, 255)
 * const palette = { colors: Uint8Array.of(0, 0, 255, 255, 0, 0) }
 * const indices = mapGifPalette(pixels, palette, { width: 2, height: 1 })
 * console.log([...indices]) // => [1, 0]
 * ```
 */
export function mapGifPalette(
  pixels: GifRgbaPixels,
  palette: GifPalette,
  options: GifSize & Omit<GifColorOptions, 'maxColors'>,
): GifBytes {
  const area = gifArea(options)

  if (pixels.length !== area * 4) {
    throw new RangeError(
      'RGBA pixel length does not match the image dimensions',
    )
  }

  paletteSize(palette)
  const output = new Uint8Array(area)

  createPaletteMapper()(
    pixels,
    palette,
    options,
    resolveColorOptions(options),
    output,
  )

  return output
}
