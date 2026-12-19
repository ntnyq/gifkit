import { GifEncoder } from '../core/encode/GifEncoder'
import type { GifByteSource } from '../types/decoder'
import type { GifEncoderOptions, GifFrameOptions } from '../types/encoder'
import type { GifBytes } from '../types/gif'
import { byteView } from '../utils/byteView'
import { readGifImage } from './readGifImage'

/**
 * An RGBA buffer or browser image source and its GIF frame settings
 */
export interface GifImageFrame extends GifFrameOptions {
  /**
   * Image to resize to the canvas, or a byte range of tightly packed full-canvas RGBA pixels
   */
  data: CanvasImageSource | Blob | URL | string | GifByteSource
}

function isByteSource(data: GifImageFrame['data']): data is GifByteSource {
  if (
    ArrayBuffer.isView(data) ||
    data instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer === 'function' &&
      data instanceof SharedArrayBuffer)
  ) {
    return true
  }

  // Buffer constructors differ between windows, while their tags are the same.
  const tag = Object.prototype.toString.call(data)

  return tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]'
}

/**
 * Encodes browser image sources or raw RGBA frames as they become available.
 * @param frames - Image frames in playback order
 * @param options - Output canvas size and encoder settings
 * @returns Owned GIF bytes
 *
 * @example
 * ```typescript
 * import { encodeGifImages } from '@ntnyq/gifkit/browser'
 * const gif = await encodeGifImages(
 *   [{ data: '/first.png', delayMs: 100 }, { data: '/second.png', delayMs: 100 }],
 *   { width: 480, height: 270, loop: 0 },
 * )
 * ```
 */
export async function encodeGifImages(
  frames: Iterable<GifImageFrame> | AsyncIterable<GifImageFrame>,
  options: GifEncoderOptions,
): Promise<GifBytes> {
  const encoder = new GifEncoder(options)
  const { width, height } = options
  const size = { width, height }

  for await (const frame of frames) {
    const { data } = frame
    const pixels = isByteSource(data)
      ? byteView(data)
      : // Await decoding before the source advances to the next frame.
        // oxlint-disable-next-line eslint/no-await-in-loop
        (await readGifImage(data, size)).pixels

    encoder.addFrame(pixels, frame)
  }

  return encoder.finish()
}
