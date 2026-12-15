import type { GifPalette } from '../../types/palette'

/**
 * Minimum difference in squared distance to two colors over one channel.
 * The difference is linear, so its minimum is the midpoint value minus
 * the absolute slope times half the span of the integer samples.
 * @param candidate - Channel value of the competing palette entry
 * @param best - Channel value of the entry nearest the cell center
 * @param center - Upper of the two middle integer samples along this axis
 * @param half - Half the number of samples along this axis
 * @returns Minimum of `error(candidate) - error(best)` before channel weighting
 */
function channelMargin(
  candidate: number,
  best: number,
  center: number,
  half: number,
): number {
  const delta = candidate - best

  // Samples run from center - half to center + half - 1.
  return (
    delta * (candidate + best - 2 * center + 1) -
    Math.abs(delta) * (2 * half - 1)
  )
}

/**
 * Reuses two levels of candidate lists until the caller replaces the palette.
 * @param metric - `'gif'` weights squared RGB differences by 2, 3 and 1.
 *   `'rgb'` gives each channel equal weight.
 * @returns A search that must be initialized with `reset` before the first lookup
 */
export function createColorSearch(metric: 'gif' | 'rgb') {
  const redWeight = metric === 'gif' ? 2 : 1
  const greenWeight = metric === 'gif' ? 3 : 1
  // RGB565 uses 16 bits per key and RGB343 uses 10. A zero size marks a
  // list that has yet to be built for the current palette.
  const cellStart = new Int32Array(65536)
  const cellSize = new Uint16Array(65536)
  const candidates: number[] = []
  const coarseStart = new Int32Array(1024)
  const coarseSize = new Uint16Array(1024)
  const coarseCandidates: number[] = []
  let entries: number[] = []
  let colors: Uint8Array

  /**
   * Clears cached candidates and indexes the opaque entries of a new palette.
   * @param palette - Packed RGB table to keep unchanged until the next reset
   * @returns Map from 24-bit RGB keys to the first matching opaque byte offset
   */
  function reset(palette: GifPalette) {
    colors = palette.colors
    const { transparentIndex } = palette
    const unique = new Map<number, number>()

    cellSize.fill(0)
    candidates.length = 0
    coarseCandidates.length = 0
    coarseSize.fill(0)

    // Retain the lowest palette index when several opaque entries share an RGB value.
    for (let index = colors.length / 3 - 1; index >= 0; index--) {
      if (index !== transparentIndex) {
        const offset = index * 3
        const key =
          (colors[offset]! << 16) |
          (colors[offset + 1]! << 8) |
          colors[offset + 2]!

        unique.set(key, offset)
      }
    }

    entries = Array.from(unique.values())

    return unique
  }

  /**
   * Searches a nonempty range of palette byte offsets for the closest color.
   * @param source - Candidate offsets into the packed RGB table
   * @param start - First candidate position, inclusive
   * @param end - Exclusive end of the candidate range
   * @param red - Red sample to match
   * @param green - Green sample to match
   * @param blue - Blue sample to match
   * @returns The lowest byte offset among entries at the minimum distance
   */
  function nearestOffset(
    source: number[],
    start: number,
    end: number,
    red: number,
    green: number,
    blue: number,
  ): number {
    if (end - start === 1) {
      return source[start]!
    }

    let bestOffset = 0
    let distance = Infinity

    for (let i = start; i < end; i++) {
      const offset = source[i]!
      const dr = red - colors[offset]!
      const dg = green - colors[offset + 1]!
      const db = blue - colors[offset + 2]!
      const error = redWeight * dr * dr + greenWeight * dg * dg + db * db

      if (error < distance || (error === distance && offset < bestOffset)) {
        bestOffset = offset
        distance = error
      }
    }

    return bestOffset
  }

  /**
   * Appends the entry closest to the center and every other entry that can
   * match or improve on its distance anywhere in the cell.
   * @param source - Palette byte offsets from the full table or parent cell
   * @param start - First position in the nonempty source range
   * @param end - Exclusive end of the source range
   * @param target - Shared list that receives this cell's candidate offsets
   * @param red - Red coordinate of the cell center
   * @param green - Green coordinate of the cell center
   * @param blue - Blue coordinate of the cell center
   * @param half - Half the red and blue cell width, in channel values
   */
  function collectCandidates(
    source: number[],
    start: number,
    end: number,
    target: number[],
    red: number,
    green: number,
    blue: number,
    half: number,
  ) {
    const bestOffset = nearestOffset(source, start, end, red, green, blue)

    target.push(bestOffset)

    if (end - start === 1) {
      return
    }

    const bestRed = colors[bestOffset]!
    const bestGreen = colors[bestOffset + 1]!
    const bestBlue = colors[bestOffset + 2]!

    for (let i = start; i < end; i++) {
      const offset = source[i]!

      if (offset === bestOffset) {
        continue
      }

      // Both grids have twice as many green bins as red or blue bins.
      const margin =
        redWeight * channelMargin(colors[offset]!, bestRed, red, half) +
        greenWeight *
          channelMargin(colors[offset + 1]!, bestGreen, green, half / 2) +
        channelMargin(colors[offset + 2]!, bestBlue, blue, half)

      // Keep ties so the per-pixel search can choose the lowest palette index.
      if (margin <= 0) {
        target.push(offset)
      }
    }
  }

  /**
   * Matches an RGB sample using the cached candidates for its RGB565 cell.
   * @param red - Red channel byte
   * @param green - Green channel byte
   * @param blue - Blue channel byte
   * @returns Zero-based index of the first closest opaque palette entry
   * @throws {RangeError} If no opaque entry is available
   */
  function findNearest(red: number, green: number, blue: number): number {
    if (!entries.length) {
      throw new RangeError('The GIF palette has no opaque color')
    }

    const cell = ((red & 248) << 8) | ((green & 252) << 3) | (blue >>> 3)

    if (cellSize[cell] === 0) {
      // Each RGB343 cell covers 4 × 4 × 4 RGB565 cells. Entries excluded
      // from the parent can be skipped in all 64 children.
      const coarse = ((red & 224) << 2) | ((green & 240) >>> 1) | (blue >>> 5)

      if (coarseSize[coarse] === 0) {
        const first = coarseCandidates.length

        collectCandidates(
          entries,
          0,
          entries.length,
          coarseCandidates,
          (red & 224) + 16,
          (green & 240) + 8,
          (blue & 224) + 16,
          16,
        )
        coarseStart[coarse] = first
        coarseSize[coarse] = coarseCandidates.length - first
      }

      const first = candidates.length
      const start = coarseStart[coarse]!

      collectCandidates(
        coarseCandidates,
        start,
        start + coarseSize[coarse]!,
        candidates,
        (red & 248) + 4,
        (green & 252) + 2,
        (blue & 248) + 4,
        4,
      )
      cellStart[cell] = first
      cellSize[cell] = candidates.length - first
    }

    const start = cellStart[cell]!
    const end = start + cellSize[cell]!

    return nearestOffset(candidates, start, end, red, green, blue) / 3
  }

  return {
    reset,
    findNearest,
  }
}
