/* oxlint-disable eslint/no-await-in-loop -- Awaiting the sink applies backpressure before reading another chunk. */

import type {
  GifChunkWriter,
  GifEncoderOptions,
  GifFrameSource,
} from '../../types/encoder'
import { snapshotEncoderOptions } from './encoderOptions'
import { GifFrameEncoder } from './GifFrameEncoder'
import { writeGifHeader, writeGifTrailer } from './writeGifBlocks'

/**
 * Writes GIF chunks in file order and waits for the sink before continuing
 * @param frames - Synchronous or asynchronous frames in playback order
 * @param options - Logical canvas dimensions and settings shared across frames
 * @param writeChunk - Sink that may retain each chunk and return a promise for backpressure
 * @returns A promise that resolves after the sink accepts the trailer
 *
 * @example
 *
 * ```typescript
 * import { writeGif } from '@ntnyq/gifkit'
 *
 * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
 * const chunks: Uint8Array[] = []
 * await writeGif(frames, { width: 1, height: 1 }, chunk => {
 *   chunks.push(chunk)
 * })
 * console.log(chunks.at(-1)?.[0]) // => 59 (the GIF trailer)
 * ```
 */
export async function writeGif(
  frames: GifFrameSource,
  options: GifEncoderOptions,
  writeChunk: GifChunkWriter,
) {
  const settings = snapshotEncoderOptions(options)
  const header = writeGifHeader(settings)
  const encoder = new GifFrameEncoder(settings)
  let hasFrames = false

  for await (const frame of frames) {
    if (!hasFrames) {
      await writeChunk(header)
      hasFrames = true
    }

    for (const chunk of encoder.encode(frame)) {
      await writeChunk(chunk)
    }
  }

  if (!hasFrames) {
    throw new RangeError('A GIF must contain at least one frame')
  }

  await writeChunk(writeGifTrailer())
}
