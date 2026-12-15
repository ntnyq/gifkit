import type { GifFrameEncoder } from './GifFrameEncoder'
import { tableBits } from './writeGifBlocks'

type Patch = ReturnType<GifFrameEncoder['prepare']>

// Transparency must remain distinct from every opaque RGB value, including black.
const TRANSPARENT_COLOR = 1 << 24

/**
 * Finds the colors actually referenced by a delta patch, including transparency.
 * Skip patches with duplicate used colors to keep remapping one-to-one for LZW.
 */
function readPatchEntries({ indices, palette, transparentIndex }: Patch) {
  const used = new Uint8Array(256)
  const entries = new Map<number, number>()
  const { colors } = palette

  for (let offset = 0; offset < indices.length; offset++) {
    used[indices[offset]!] = 1
  }

  for (let index = 0; index < used.length; index++) {
    if (!used[index]) {
      continue
    }

    const offset = index * 3
    const color =
      index === transparentIndex
        ? TRANSPARENT_COLOR
        : (colors[offset]! << 16) |
          (colors[offset + 1]! << 8) |
          colors[offset + 2]!

    if (entries.has(color)) {
      return
    }

    entries.set(color, index)
  }

  return entries
}

/**
 * Plans a global palette from frequently used patch colors. Reusing a patch
 * must use the same minimum LZW code size, keeping the compressed size stable.
 */
export function planHybridPalette(patches: Iterable<Patch>, maxColors: number) {
  const frequencies = new Map<number, number>()
  const frames: { colors: number[]; bits: number }[] = []

  for (const patch of patches) {
    const entries = readPatchEntries(patch)

    if (!entries || entries.size > maxColors) {
      continue
    }

    const colors = [...entries.keys()]

    for (const color of colors) {
      frequencies.set(color, (frequencies.get(color) ?? 0) + 1)
    }

    frames.push({ colors, bits: tableBits(patch.palette) })
  }

  const ranked = [...frequencies.keys()].toSorted(
    (first, second) => frequencies.get(second)! - frequencies.get(first)!,
  )
  const ranks = new Map(
    ranked.slice(0, maxColors).map((color, index) => [color, index]),
  )
  let bestSize = 0
  let bestSavings = 0

  for (let bits = 1; bits <= 8; bits++) {
    const size = Math.min(1 << bits, maxColors, ranked.length)
    const minimum = Math.max(2, bits)
    let savedLocalBytes = 0

    for (const frame of frames) {
      if (
        Math.max(2, frame.bits) === minimum &&
        frame.colors.every(color => (ranks.get(color) ?? maxColors) < size)
      ) {
        savedLocalBytes += (1 << frame.bits) * 3
      }
    }

    const savings = savedLocalBytes - (1 << bits) * 3

    if (savings > bestSavings) {
      bestSavings = savings
      bestSize = size
    }

    if (size === maxColors || size === ranked.length) {
      break
    }
  }

  if (bestSize === 0) {
    return
  }

  const indices = new Map<number, number>()
  const colors = new Uint8Array(bestSize * 3)

  for (let index = 0; index < bestSize; index++) {
    const color = ranked[index]!
    const offset = index * 3

    indices.set(color, index)
    colors[offset] = color >>> 16
    colors[offset + 1] = color >>> 8
    colors[offset + 2] = color
  }

  const palette = { colors }
  const minimum = Math.max(2, tableBits(palette))

  function remap(patch: Patch): Patch {
    if (minimum !== Math.max(2, tableBits(patch.palette))) {
      return patch
    }

    const entries = readPatchEntries(patch)
    const mapping = new Uint8Array(256)

    if (!entries) {
      return patch
    }

    for (const [color, index] of entries) {
      const sharedIndex = indices.get(color)

      if (sharedIndex === undefined) {
        return patch
      }

      mapping[index] = sharedIndex
    }

    // The prepared delta indices are owned scratch space. Delta history stores RGB separately.
    for (let index = 0; index < patch.indices.length; index++) {
      patch.indices[index] = mapping[patch.indices[index]!]!
    }

    return {
      ...patch,
      palette,
      hasLocalPalette: false,
      transparentIndex:
        patch.transparentIndex === undefined
          ? undefined
          : mapping[patch.transparentIndex],
      deltaData: undefined,
    }
  }

  return {
    palette,
    remap,
  }
}
