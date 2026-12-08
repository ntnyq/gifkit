import { GIF_INTERLACE_PASSES } from '../../constants/gifFormat'
import type { GifFrameInfo, GifInfo } from '../../types/decoder'

/**
 * Logical dimensions and global background information needed for compositing
 */
type Screen = Pick<
  GifInfo,
  'width' | 'height' | 'backgroundIndex' | 'globalPalette'
>

/**
 * Packs the global background color for writes through a `Uint32Array` view of RGBA bytes
 * @param screen - Global table and logical background index
 * @param info - Frame metadata used to recognize a transparent background index
 * @returns A one-element packed pixel, transparent black when no visible background is defined
 *
 * @example
 *
 * ```typescript
 * const rect = { left: 0, top: 0, width: 1, height: 1 }
 * const info = { index: 0, rect, delayMs: 0, disposal: 'keep', interlaced: false } as const
 * console.log(backgroundColor(rect, info)[0]) // => 0
 * ```
 */
export function backgroundColor(
  screen: Screen,
  info: GifFrameInfo,
): Uint32Array {
  const pixel = new Uint8ClampedArray(4)
  const index = screen.backgroundIndex
  const colors = screen.globalPalette?.colors

  if (colors && index !== undefined && index !== info.transparentIndex) {
    pixel.set(colors.subarray(index * 3, index * 3 + 3))
    pixel[3] = 255
  }

  return new Uint32Array(pixel.buffer)
}

/**
 * Expands indexed image data into an RGBA destination, respecting interlace and transparency
 * @param canvas - Zero-offset RGBA destination buffer in row order
 * @param canvasWidth - Destination width in pixels
 * @param canvasHeight - Destination height in pixels
 * @param info - Image rectangle and rendering flags
 * @param colors - Active palette as packed RGB triplets
 * @param indices - Decoded indices in GIF data order
 * @param patch - Whether to draw at the destination origin instead of the logical image offset
 *
 * @example
 *
 * ```typescript
 * const canvas = new Uint8ClampedArray(4)
 * const rect = { left: 0, top: 0, width: 1, height: 1 }
 * const info = { index: 0, rect, delayMs: 0, disposal: 'keep', interlaced: false } as const
 * drawGifImage(canvas, 1, 1, info, Uint8Array.of(255, 0, 0), Uint8Array.of(0), false)
 * console.log([...canvas]) // => [255, 0, 0, 255]
 * ```
 */
export function drawGifImage(
  canvas: Uint8ClampedArray<ArrayBuffer>,
  canvasWidth: number,
  canvasHeight: number,
  info: GifFrameInfo,
  colors: Uint8Array,
  indices: Uint8Array,
  patch: boolean,
): void {
  const { width, height, left, top } = info.rect
  const x = patch ? 0 : left
  const y = patch ? 0 : top
  const rowWidth = Math.min(width, canvasWidth - x)
  const rowCount = Math.min(height, canvasHeight - y)

  if (rowWidth <= 0 || rowCount <= 0) {
    return
  }

  const packed = new Uint8ClampedArray((colors.length / 3) * 4)

  for (let index = 0; index < packed.length / 4; index++) {
    const src = index * 3
    const dest = index * 4

    packed[dest] = colors[src]!
    packed[dest + 1] = colors[src + 1]!
    packed[dest + 2] = colors[src + 2]!
    packed[dest + 3] = 255
  }

  // Reinterpret both buffers in native byte order to copy four RGBA bytes per write.
  const table = new Uint32Array(packed.buffer)
  const pixels = new Uint32Array(canvas.buffer)
  let source = 0
  const passes = info.interlaced ? GIF_INTERLACE_PASSES : [[0, 1] as const]

  for (const [start, step] of passes) {
    for (let row = start; row < height; row += step) {
      if (row < rowCount) {
        let target = (y + row) * canvasWidth + x

        for (let column = 0; column < rowWidth; column++, target++) {
          const index = indices[source + column]!

          if (index === info.transparentIndex) {
            continue
          }

          if (index >= table.length) {
            throw new Error('GIF image index is outside its color table')
          }

          pixels[target] = table[index]!
        }
      }

      // A clipped row still consumes its full width in the encoded image.
      source += width
    }
  }
}

/**
 * Keeps a logical canvas across frames and applies each frame's disposal after rendering
 * @param screen - Logical dimensions and global background information
 * @returns A renderer that advances the canvas for each frame and optionally snapshots its visible RGBA pixels
 *
 * @example
 *
 * ```typescript
 * const render = createGifCompositor({ width: 1, height: 1 })
 * const rect = { left: 0, top: 0, width: 1, height: 1 }
 * const info = { index: 0, rect, delayMs: 0, disposal: 'keep', interlaced: false } as const
 * const pixels = render(info, Uint8Array.of(255, 0, 0), Uint8Array.of(0), true)
 * console.log(pixels && [...pixels]) // => [255, 0, 0, 255]
 * ```
 */
export function createGifCompositor(screen: Screen) {
  const { width, height } = screen
  const canvas = new Uint8ClampedArray(width * height * 4)
  const pixels = new Uint32Array(canvas.buffer)
  let isFirstFrame = true
  let previous: Uint32Array | undefined

  return (
    info: GifFrameInfo,
    colors: Uint8Array,
    indices: Uint8Array,
    yieldPixels: boolean,
  ) => {
    if (isFirstFrame) {
      // A transparent first image is displayed over the host surface by GIF viewers.
      if (info.transparentIndex === undefined) {
        pixels.fill(backgroundColor(screen, info)[0]!)
      }

      isFirstFrame = false
    }

    const { rect, disposal } = info
    const rowWidth = Math.max(0, Math.min(rect.width, width - rect.left))
    const rows = Math.max(0, Math.min(rect.height, height - rect.top))
    const area = rowWidth * rows

    // Only pixels within the clipped image rectangle can change during drawing.
    if (disposal === 'restore-previous' && area > 0) {
      if (!previous || previous.length < area) {
        previous = new Uint32Array(area)
      }

      for (let row = 0; row < rows; row++) {
        const start = (rect.top + row) * width + rect.left

        previous.set(pixels.subarray(start, start + rowWidth), row * rowWidth)
      }
    }

    drawGifImage(canvas, width, height, info, colors, indices, false)
    // Snapshot the displayed frame before disposal prepares the canvas for its successor.
    const output = yieldPixels ? canvas.slice() : undefined

    if (disposal === 'restore-background') {
      const background =
        info.transparentIndex === undefined
          ? backgroundColor(screen, info)[0]!
          : 0

      for (let row = 0; row < rows; row++) {
        const start = (rect.top + row) * width + rect.left

        pixels.fill(background, start, start + rowWidth)
      }
    } else if (disposal === 'restore-previous' && previous && area > 0) {
      for (let row = 0; row < rows; row++) {
        const start = (rect.top + row) * width + rect.left

        pixels.set(
          previous.subarray(row * rowWidth, (row + 1) * rowWidth),
          start,
        )
      }
    }

    return output
  }
}
