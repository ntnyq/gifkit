import type { GifEncoderOptions, GifFrame } from '../../types/encoder'
import type { GifBytes } from '../../types/gif'
import { snapshotEncoderOptions } from './encoderOptions'
import { GifFrameEncoder } from './GifFrameEncoder'

/**
 * Encodes a standalone GIF image block without a screen header or trailer.
 * @param frame - RGBA or indexed frame with its own timing and disposal settings
 * @param options - Canvas and global palette settings matching the intended header
 * @yields Owned image header and data sub-blocks. A single frame's delay is rounded independently.
 *
 * @example
 * ```typescript
 * import { encodeGifFrameChunks, writeGifHeader, writeGifTrailer } from '@ntnyq/gifkit'
 * const options = { width: 1, height: 1 }
 * const frame = { pixels: Uint8Array.of(255, 0, 0, 255) }
 * const chunks = [writeGifHeader(options), ...encodeGifFrameChunks(frame, options), writeGifTrailer()]
 * const gif = new Blob(chunks, { type: 'image/gif' })
 * ```
 */
export function* encodeGifFrameChunks(
  frame: GifFrame,
  options: GifEncoderOptions,
): Generator<GifBytes, void> {
  const settings = snapshotEncoderOptions(options)

  yield* new GifFrameEncoder(settings).encode(frame)
}
