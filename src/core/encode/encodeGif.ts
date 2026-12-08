import type { GifEncoderOptions, GifFrame } from '../../types/encoder'
import type { GifBytes } from '../../types/gif'
import { GifEncoder } from './GifEncoder'

/**
 * Encodes a synchronous sequence of frames into a single GIF
 * @param frames - RGBA or indexed frames in playback order, with at least one frame
 * @param options - Logical canvas dimensions and settings shared across frames
 * @returns Owned bytes for the complete GIF
 *
 * @example
 *
 * ```typescript
 * import { encodeGif } from '@ntnyq/gifkit'
 *
 * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 }]
 * const bytes = encodeGif(frames, { width: 1, height: 1 })
 * console.log(new TextDecoder().decode(bytes.subarray(0, 6))) // => 'GIF89a'
 * ```
 */
export function encodeGif(
  frames: Iterable<GifFrame>,
  options: GifEncoderOptions,
): GifBytes {
  const encoder = new GifEncoder(options)

  for (const frame of frames) {
    if ('pixels' in frame) {
      encoder.addFrame(frame.pixels, frame)
    } else {
      encoder.addIndexedFrame(frame)
    }
  }

  return encoder.finish()
}
