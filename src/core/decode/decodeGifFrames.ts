import type {
  GifByteSource,
  GifDecodedFrame,
  GifDecodeFramesOptions,
  GifDecodeOptions,
} from '../../types/decoder'
import { checkInteger } from '../../utils/validation'
import { decodeLzw } from '../lzw/decodeLzw'
import { createGifCompositor, drawGifImage } from './compositeGifFrame'
import { openGif } from './readGifInfo'

/**
 * Lazily decodes RGBA frames for the requested range.
 * Composited output decodes earlier frames when needed to rebuild the canvas.
 * @param source - GIF bytes kept readable for the lifetime of the iterator
 * @param options - Output layout, zero-based range and resource limits
 * @yields Each requested frame with its own RGBA buffer
 *
 * @example
 *
 * ```typescript
 * import { encodeGif } from '@ntnyq/gifkit'
 * import { decodeGifFrames } from '@ntnyq/gifkit/decode'
 *
 * const bytes = encodeGif(
 *   [{ pixels: Uint8Array.of(255, 0, 0, 255) }],
 *   { width: 1, height: 1 },
 * )
 * for (const frame of decodeGifFrames(bytes, { mode: 'patch' })) {
 *   console.log(frame.index, [...frame.pixels]) // => 0 [255, 0, 0, 255]
 * }
 * ```
 */
export function* decodeGifFrames(
  source: GifByteSource,
  options: GifDecodeFramesOptions = {},
): Generator<GifDecodedFrame, void> {
  const {
    mode = 'composited',
    limits,
    startFrame = 0,
    endFrameExclusive,
  } = options

  checkInteger(startFrame, 0, Number.MAX_SAFE_INTEGER, 'startFrame')

  if (endFrameExclusive !== undefined) {
    checkInteger(
      endFrameExclusive,
      startFrame,
      Number.MAX_SAFE_INTEGER,
      'endFrameExclusive',
    )
  }

  if (mode !== 'composited' && mode !== 'patch') {
    throw new RangeError('Unknown GIF decode mode')
  }

  const { screen, data, blocks } = openGif(source, limits)

  if (endFrameExclusive === startFrame) {
    return
  }

  let composite: ReturnType<typeof createGifCompositor> | undefined
  let decodedPixels = 0

  for (const block of blocks) {
    if (block.kind !== 'image') {
      continue
    }

    const { info, colors, dataOffset, minimumSize } = block
    const emit = info.index >= startFrame

    if (mode === 'patch' && !emit) {
      continue
    }

    const width = mode === 'patch' ? info.rect.width : screen.width
    const height = mode === 'patch' ? info.rect.height : screen.height
    const size = info.rect.width * info.rect.height

    // Charge for the larger area because an image patch can extend past the logical canvas.
    decodedPixels += Math.max(size, width * height)

    if (decodedPixels > (limits?.maxDecodedPixels ?? Infinity)) {
      throw new RangeError('GIF exceeds maxDecodedPixels')
    }

    const indices = decodeLzw(data, dataOffset, minimumSize, size)
    let pixels: Uint8ClampedArray<ArrayBuffer> | undefined

    if (mode === 'patch') {
      pixels = new Uint8ClampedArray(size * 4)
      drawGifImage(pixels, width, height, info, colors, indices, true)
    } else {
      composite ??= createGifCompositor(screen)
      pixels = composite(info, colors, indices, emit)
    }

    if (emit && pixels) {
      yield { ...info, width, height, pixels }
    }

    if (
      endFrameExclusive !== undefined &&
      info.index + 1 === endFrameExclusive
    ) {
      return
    }
  }
}

/**
 * Decodes a single frame, compositing earlier frames when required
 * @param source - GIF buffer or a view of the GIF's byte range
 * @param index - Zero-based position in image order
 * @param options - Output layout and resource limits
 * @returns The requested frame with an owned RGBA buffer
 * @throws {RangeError} If the index is invalid or the frame does not exist
 *
 * @example
 *
 * ```typescript
 * import { encodeGif } from '@ntnyq/gifkit'
 * import { decodeGifFrame } from '@ntnyq/gifkit/decode'
 *
 * const bytes = encodeGif(
 *   [{ pixels: Uint8Array.of(255, 0, 0, 255) }],
 *   { width: 1, height: 1 },
 * )
 * const frame = decodeGifFrame(bytes, 0)
 * console.log([...frame.pixels]) // => [255, 0, 0, 255]
 * ```
 */
export function decodeGifFrame(
  source: GifByteSource,
  index: number,
  options: GifDecodeOptions = {},
): GifDecodedFrame {
  checkInteger(index, 0, Number.MAX_SAFE_INTEGER - 1, 'frame index')
  const frames = decodeGifFrames(source, {
    ...options,
    startFrame: index,
    endFrameExclusive: index + 1,
  })
  const frame = frames.next()

  frames.return()

  if (frame.done) {
    throw new RangeError(`GIF frame ${index} does not exist`)
  }

  return frame.value
}
