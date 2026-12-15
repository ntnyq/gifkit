import type { GifRect, GifSize } from '../../types/gif'

// The high bit above the packed RGB marks pixels we can keep from the previous frame.
const UNCHANGED_PIXEL = 1 << 24

/**
 * Finds changed displayed colors, marks unchanged pixels and records indices that must be drawn
 * @param colors - RGB triplets for the current frame's palette
 * @param indices - Current frame's row-ordered palette indices
 * @param previous - Packed RGB from the last frame, overwritten with the current colors
 * @param used - Scratch table of indices used by changed pixels
 * @param size - Logical canvas dimensions
 * @param firstFrame - Whether to emit the full canvas regardless of prior contents
 * @returns The changed rectangle and whether it contains pixels that can be skipped
 */
export function findChangedRect(
  colors: Uint8Array,
  indices: Uint8Array,
  previous: Uint32Array,
  used: Uint8Array,
  { width, height }: GifSize,
  firstFrame: boolean,
) {
  const rgb = new Uint32Array(colors.length / 3)

  for (let index = 0; index < rgb.length; index++) {
    const offset = index * 3

    rgb[index] =
      (colors[offset]! << 16) | (colors[offset + 1]! << 8) | colors[offset + 2]!
  }

  if (firstFrame) {
    for (let index = 0; index < indices.length; index++) {
      previous[index] = rgb[indices[index]!]!
    }

    return {
      rect: { left: 0, top: 0, width, height },
      hasUnchangedPixels: false,
    }
  }

  used.fill(0)
  let changed = 0
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0, index = 0; y < height; y++) {
    for (let x = 0; x < width; x++, index++) {
      const entry = indices[index]!
      const color = rgb[entry]!

      if (color === (previous[index]! & (UNCHANGED_PIXEL - 1))) {
        previous[index] = color | UNCHANGED_PIXEL
        continue
      }

      previous[index] = color
      used[entry] = 1
      changed++
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = y
    }
  }

  // Keep the duration of an unchanged frame by writing one identical pixel.
  if (changed === 0) {
    return {
      rect: { left: 0, top: 0, width: 1, height: 1 },
      hasUnchangedPixels: false,
    }
  }

  const rect = { left, top, width: right - left + 1, height: bottom - top + 1 }

  return {
    rect,
    hasUnchangedPixels: changed < rect.width * rect.height,
  }
}

/**
 * Copies the patch and replaces marked pixels with its frame-local transparent index
 */
export function maskUnchangedPixels(
  indices: Uint8Array,
  previous: Uint32Array,
  { left, top, width, height }: GifRect,
  stride: number,
  transparentIndex: number,
  output: Uint8Array,
) {
  let target = 0

  for (let row = 0; row < height; row++) {
    const start = (top + row) * stride + left
    const end = start + width

    for (let index = start; index < end; index++, target++) {
      output[target] =
        previous[index]! & UNCHANGED_PIXEL ? transparentIndex : indices[target]!
    }
  }
}

/**
 * Finds the nontransparent bounds after alpha thresholding and dithering
 * @param indices - Mapped full-canvas palette indices in row order
 * @param transparentIndex - Index representing a transparent pixel
 * @param size - Logical canvas dimensions
 * @returns Visible bounds, or one transparent pixel to carry an empty frame's delay
 */
export function findVisibleRect(
  indices: Uint8Array,
  transparentIndex: number,
  { width, height }: GifSize,
): GifRect {
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0, index = 0; y < height; y++) {
    for (let x = 0; x < width; x++, index++) {
      if (indices[index] !== transparentIndex) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
    }
  }

  return right < 0
    ? { left: 0, top: 0, width: 1, height: 1 }
    : { left, top, width: right - left + 1, height: bottom - top + 1 }
}
