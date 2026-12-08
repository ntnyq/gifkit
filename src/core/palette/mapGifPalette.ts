import type { GifBytes, GifRgbaPixels, GifSize } from '../../types/gif'
import type { GifColorOptions, GifPalette } from '../../types/palette'
import {
  gifArea,
  paletteSize,
  resolveColorOptions,
} from '../../utils/validation'
import { createDither } from './ditherPixels'
import { flattenChannel } from './quantizeGifPalette'

/**
 * Node in the palette's RGB search tree
 */
interface ColorNode {
  /**
   * Index in the original palette
   */
  color: number
  /**
   * RGB channel used for the split, with red at 0 and blue at 2
   */
  axis: number
  /**
   * Child on the lower side of the split channel
   */
  left: ColorNode | undefined
  /**
   * Child on the upper side of the split channel
   */
  right: ColorNode | undefined
}

/**
 * Red, green and blue weights for squared color distance
 */
const CHANNEL_WEIGHTS = [2, 3, 1]

/**
 * Builds a balanced search tree by taking the median on successive RGB axes
 * @param colors - Palette as packed RGB triplets
 * @param entries - Candidate indices, sorted in place at this level
 * @param depth - Current depth, which selects the split channel
 * @returns The root of this subtree, or `undefined` when no entries remain
 */
function buildColorTree(
  colors: Uint8Array,
  entries: number[],
  depth = 0,
): ColorNode | undefined {
  if (entries.length === 0) {
    return
  }

  const axis = depth % 3

  entries.sort((a, b) => colors[a * 3 + axis]! - colors[b * 3 + axis]!)
  const middle = entries.length >>> 1

  return {
    color: entries[middle]!,
    axis,
    left: buildColorTree(colors, entries.slice(0, middle), depth + 1),
    right: buildColorTree(colors, entries.slice(middle + 1), depth + 1),
  }
}

/**
 * Creates a mapper that reuses exact-color and RGB565 candidate caches for an unchanged palette object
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
  const cellStart = new Int32Array(65536)
  const cellSize = new Uint16Array(65536)
  const candidates: number[] = []
  let previousPalette: GifPalette | undefined
  let tree: ColorNode | undefined
  let nearest = 0
  let distance = Infinity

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
      const unique = new Map<number, number>()

      cacheKeys.fill(-1)
      cellSize.fill(0)
      candidates.length = 0

      // Retain the lowest palette index when several opaque entries share an RGB value.
      for (let index = colors.length / 3 - 1; index >= 0; index--) {
        if (index !== transparentIndex) {
          const offset = index * 3
          const key =
            (colors[offset]! << 16) |
            (colors[offset + 1]! << 8) |
            colors[offset + 2]!

          unique.set(key, index)
          const slot = Math.imul(key, 0x9e3779b1) >>> 17

          cacheKeys[slot] = key
          cacheValues[slot] = index
        }
      }

      tree = buildColorTree(colors, Array.from(unique.values()))
      previousPalette = palette
    }

    function search(
      node: ColorNode,
      red: number,
      green: number,
      blue: number,
    ): void {
      const offset = node.color * 3
      const dr = red - colors[offset]!
      const dg = green - colors[offset + 1]!
      const db = blue - colors[offset + 2]!
      const error = 2 * dr * dr + 3 * dg * dg + db * db

      if (error < distance || (error === distance && node.color < nearest)) {
        nearest = node.color
        distance = error
      }

      const delta = node.axis === 0 ? dr : node.axis === 1 ? dg : db
      const first = delta < 0 ? node.left : node.right
      const second = delta < 0 ? node.right : node.left

      if (first) {
        search(first, red, green, blue)
      }

      if (second && delta * delta * CHANNEL_WEIGHTS[node.axis]! <= distance) {
        search(second, red, green, blue)
      }
    }

    function collectCandidates(
      node: ColorNode,
      red: number,
      green: number,
      blue: number,
      bestOffset: number,
      radius: number,
    ): void {
      const offset = node.color * 3
      const r = colors[offset]!
      const g = colors[offset + 1]!
      const b = colors[offset + 2]!
      const dr = red - r
      const dg = green - g
      const db = blue - b

      if (
        offset !== bestOffset &&
        2 * dr * dr + 3 * dg * dg + db * db <= radius
      ) {
        const bestRed = colors[bestOffset]!
        const bestGreen = colors[bestOffset + 1]!
        const bestBlue = colors[bestOffset + 2]!
        // The difference between squared distances is linear. Minimize it over the
        // cell at the corner nearest the competing color's side of each axis.
        const minRed = r - bestRed
        const minGreen = g - bestGreen
        const minBlue = b - bestBlue
        const margin =
          2 * minRed * (r + bestRed - 2 * (red + (minRed > 0 ? 3 : -4))) +
          3 *
            minGreen *
            (g + bestGreen - 2 * (green + (minGreen > 0 ? 1 : -2))) +
          minBlue * (b + bestBlue - 2 * (blue + (minBlue > 0 ? 3 : -4)))

        if (margin <= 0) {
          candidates.push(offset)
        }
      }

      const delta = node.axis === 0 ? dr : node.axis === 1 ? dg : db
      const crossesSplit = delta * delta * CHANNEL_WEIGHTS[node.axis]! <= radius

      if (node.left && (delta <= 0 || crossesSplit)) {
        collectCandidates(node.left, red, green, blue, bestOffset, radius)
      }

      if (node.right && (delta >= 0 || crossesSplit)) {
        collectCandidates(node.right, red, green, blue, bestOffset, radius)
      }
    }

    function lookup(red: number, green: number, blue: number): number {
      const key = (red << 16) | (green << 8) | blue
      const slot = Math.imul(key, 0x9e3779b1) >>> 17

      if (cacheKeys[slot] === key) {
        return cacheValues[slot]!
      }

      if (!tree) {
        throw new RangeError('The GIF palette has no opaque color')
      }

      const cell = ((red & 248) << 8) | ((green & 252) << 3) | (blue >>> 3)

      if (cellSize[cell] === 0) {
        const centerRed = (red & 248) + 4
        const centerGreen = (green & 252) + 2
        const centerBlue = (blue & 248) + 4

        distance = Infinity
        search(tree, centerRed, centerGreen, centerBlue)
        const first = candidates.length

        candidates.push(nearest * 3)
        // By the triangle inequality, a closer color anywhere in the cell must
        // lie within twice the cell radius of the center's nearest distance.
        // The RGB565 cell extends by at most (4, 2, 4), giving a weighted squared radius of 60.
        const radius = Math.ceil((Math.sqrt(distance) + 2 * Math.sqrt(60)) ** 2)

        collectCandidates(
          tree,
          centerRed,
          centerGreen,
          centerBlue,
          nearest * 3,
          radius,
        )
        cellStart[cell] = first
        cellSize[cell] = candidates.length - first
      }

      const start = cellStart[cell]!
      const end = start + cellSize[cell]!
      let color = candidates[start]!

      if (end - start > 1) {
        let best = Infinity

        for (let index = start; index < end; index++) {
          const offset = candidates[index]!
          const dr = red - colors[offset]!
          const dg = green - colors[offset + 1]!
          const db = blue - colors[offset + 2]!
          const error = 2 * dr * dr + 3 * dg * dg + db * db

          if (error < best || (error === best && offset < color)) {
            color = offset
            best = error
          }
        }
      }

      const entry = color / 3

      cacheKeys[slot] = key
      cacheValues[slot] = entry

      return entry
    }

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
 * Maps an RGBA image to its closest palette colors and optional transparent entry
 * @param pixels - Tightly packed RGBA data matching the supplied width and height
 * @param palette - Color table with a reserved index if any mapped pixels are transparent
 * @param options - Image dimensions and optional alpha, dithering and matte settings
 * @returns Owned palette indices in ordinary row order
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
