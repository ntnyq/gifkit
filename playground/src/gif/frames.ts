import { encodeGif } from '@ntnyq/gifkit'
import { GIF_LIMITS } from '@/config/studio'
import type { Scene } from '@/types/studio'
import { inspectGif } from './codec'
import { renderScene } from './scenes'

/**
 * Reject invalid or oversized frame allocations before drawing.
 * @param width - Target width in pixels
 * @param height - Target height in pixels
 * @param count - Number of frames
 */
export function checkSize(width: number, height: number, count = 1) {
  if (
    ![width, height, count].every(n => Number.isInteger(n) && n > 0) ||
    width > 8192 ||
    height > 8192 ||
    count > GIF_LIMITS.maxFrames ||
    width * height * count > GIF_LIMITS.maxDecodedPixels
  ) {
    throw new RangeError('error.limit')
  }
}

/** Source bitmaps and sprite atlases may exceed the single GIF canvas limit. */
export function checkGifSize(width: number, height: number, count: number) {
  checkSize(width, height, count)

  if (width * height > GIF_LIMITS.maxCanvasPixels) {
    throw new RangeError('error.limit')
  }
}

/**
 * Read the editable timeline from a GIF.
 * @param bytes - GIF file contents
 * @returns Loop setting and source frames
 */
export function readFrames(bytes: Uint8Array<ArrayBuffer>) {
  const { frames, info } = inspectGif(bytes)

  return {
    loop: info.loop,
    frames: frames.map(frame => ({
      image: new ImageData(frame.pixels, frame.width, frame.height),
      delay: frame.delayMs,
    })),
  }
}

/**
 * Create a repeatable sequence for the selected scene.
 * @param scene - Built-in animation name
 * @param isEditor - Whether to round-trip the sample through GIF
 * @returns Frames with individual delays
 */
export function createSample(scene: Scene, isEditor: boolean) {
  const frames = Array.from({ length: 12 }, (_, i) => ({
    image: renderScene(scene, i / 12, isEditor ? 320 : 160),
    delay: isEditor ? 100 : 150,
  }))

  if (!isEditor) {
    return frames
  }

  const bytes = encodeGif(
    frames.map(({ image, delay }) => ({
      pixels: image.data,
      delayMs: delay,
    })),
    { width: 320, height: 180, frameOptimization: 'opaque-delta' },
  )

  return readFrames(bytes).frames
}

/**
 * Fit an image to the output canvas with the requested crop policy.
 * @param image - Source RGBA pixels
 * @param width - Target width in pixels
 * @param height - Target height in pixels
 * @param fit - Resizing policy
 * @returns Resized RGBA pixels
 */
export function resize(
  image: ImageData,
  width: number,
  height: number,
  fit: string,
) {
  if (width === image.width && height === image.height) {
    return image
  }

  const source = new OffscreenCanvas(image.width, image.height)

  source.getContext('2d')!.putImageData(image, 0, 0)
  const target = new OffscreenCanvas(width, height)
  const ctx = target.getContext('2d')!
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    width / image.width,
    height / image.height,
  )
  const w = fit === 'stretch' ? width : image.width * scale
  const h = fit === 'stretch' ? height : image.height * scale

  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h)

  return ctx.getImageData(0, 0, width, height)
}

const thumbnails = new WeakMap<ImageData, ImageData>()

/** Reuse a small preview for every occurrence of the same source frame. */
export function thumbnail(image: ImageData) {
  let preview = thumbnails.get(image)

  if (!preview) {
    preview = resize(image, 90, 55, 'contain')
    thumbnails.set(image, preview)
  }

  return preview
}

/**
 * Trim the timeline before applying the playback direction.
 * @param frames - Input timeline
 * @param from - First frame, one-based
 * @param to - Inclusive last frame or zero for the entire remainder
 * @param direction - Playback order
 * @returns Frames in output order without duplicate turnaround frames
 */
export function arrange<T>(
  frames: T[],
  from: number,
  to: number,
  direction: string,
) {
  const selected = frames.slice(from - 1, to || frames.length)

  if (!selected.length) {
    throw new RangeError('error.trim')
  }

  if (direction === 'reverse') {
    return selected.toReversed()
  }

  if (direction === 'pingpong') {
    return [...selected, ...selected.slice(1, -1).toReversed()]
  }

  return selected
}

/**
 * Compute the row-major cells and dimensions of a sprite sheet.
 * @param width - Target width in pixels
 * @param height - Target height in pixels
 * @param count - Number of frames
 * @param columns - Cells per row
 * @param gap - Pixels between adjacent sprites
 * @returns Sheet dimensions and cell rectangles
 */
export function planSheet(
  width: number,
  height: number,
  count: number,
  columns: number,
  gap: number,
) {
  checkSize(width, height, count)
  const rows = Math.ceil(count / columns)
  const sheetWidth = columns * (width + gap) - gap
  const sheetHeight = rows * (height + gap) - gap

  checkSize(sheetWidth, sheetHeight)
  const cells = Array.from({ length: count }, (_, i) => ({
    x: (i % columns) * (width + gap),
    y: Math.floor(i / columns) * (height + gap),
    width,
    height,
  }))

  return {
    width: sheetWidth,
    height: sheetHeight,
    columns,
    rows,
    gap,
    cells,
  }
}

/**
 * Extract equal-sized sprites while excluding gutters.
 * @param image - Source RGBA pixels
 * @param columns - Cells per row
 * @param rows - Rows of sprites
 * @param gap - Pixels between adjacent sprites
 * @param count - Number of frames
 * @param delay - Display time in milliseconds
 * @returns Frames in reading order
 */
export function sliceSheet(
  image: ImageData,
  columns: number,
  rows: number,
  gap: number,
  count: number,
  delay: number,
) {
  const width = (image.width + gap) / columns - gap
  const height = (image.height + gap) / rows - gap

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    count > columns * rows
  ) {
    throw new RangeError('error.grid')
  }

  const layout = planSheet(width, height, count || columns * rows, columns, gap)
  const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d', {
    willReadFrequently: true,
  })!

  ctx.putImageData(image, 0, 0)

  return layout.cells.map(({ x, y }) => ({
    image: ctx.getImageData(x, y, width, height),
    delay,
  }))
}
