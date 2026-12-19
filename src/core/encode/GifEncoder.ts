import type {
  GifEncoderOptions,
  GifFrameOptions,
  GifIndexedFrame,
} from '../../types/encoder'
import type { GifBytes, GifRgbaPixels } from '../../types/gif'
import { joinBytes } from '../../utils/byteView'
import { snapshotEncoderOptions, snapshotFrameOptions } from './encoderOptions'
import { GifFrameEncoder } from './GifFrameEncoder'
import { writeGifHeader, writeGifTrailer } from './writeGifBlocks'

/**
 * Incrementally encodes frames and buffers the encoded GIF
 *
 * @example
 *
 * ```typescript
 * import { GifEncoder } from '@ntnyq/gifkit'
 *
 * const encoder = new GifEncoder({ width: 1, height: 1 })
 * encoder.addFrame(Uint8Array.of(255, 0, 0, 255))
 * const bytes = encoder.finish() // A complete one-frame GIF
 * ```
 */
export class GifEncoder {
  private readonly header: GifBytes
  private readonly encoder: GifFrameEncoder
  private chunks: GifBytes[]
  private finished: GifBytes | undefined

  /**
   * Initializes an empty GIF and snapshots the encoder settings
   * @param options - Logical canvas dimensions and settings shared across frames
   */
  constructor(options: GifEncoderOptions) {
    const settings = snapshotEncoderOptions(options)

    this.header = writeGifHeader(settings)
    this.encoder = new GifFrameEncoder(settings)
    this.chunks = [this.header]
  }

  /**
   * Encodes a full RGBA frame synchronously so the pixel buffer can be reused
   * @param pixels - Tightly packed RGBA bytes covering the entire logical canvas
   * @param options - Duration and disposal for this frame
   *
   * @example
   *
   * ```typescript
   * import { GifEncoder } from '@ntnyq/gifkit'
   *
   * const encoder = new GifEncoder({ width: 1, height: 1 })
   * const pixels = Uint8Array.of(255, 0, 0, 255)
   * encoder.addFrame(pixels, { delayMs: 120 })
   * pixels.fill(0) // The encoded frame retains its original red pixel.
   * ```
   */
  addFrame(pixels: GifRgbaPixels, options?: GifFrameOptions) {
    this.checkOpen()

    const frame = { pixels, ...snapshotFrameOptions(options) }

    for (const chunk of this.encoder.encode(frame)) {
      this.chunks.push(chunk)
    }
  }

  /**
   * Encodes palette indices with a local or global color table
   * @param frame - Row-ordered indices and the frame's placement, timing and palette settings
   *
   * @example
   *
   * ```typescript
   * import { GifEncoder } from '@ntnyq/gifkit'
   *
   * const encoder = new GifEncoder({ width: 1, height: 1 })
   * encoder.addIndexedFrame({
   *   indices: Uint8Array.of(0),
   *   palette: { colors: Uint8Array.of(255, 0, 0) },
   * })
   * const bytes = encoder.finish() // A GIF with one red pixel.
   * ```
   */
  addIndexedFrame(frame: GifIndexedFrame) {
    this.checkOpen()

    for (const chunk of this.encoder.encode(frame)) {
      this.chunks.push(chunk)
    }
  }

  /**
   * Finalizes the animation and closes the encoder until `reset()` is called
   * @returns The owned GIF bytes. Repeated calls before `reset()` return the same array.
   * @throws {RangeError} If no frame has been added
   *
   * @example
   *
   * ```typescript
   * import { GifEncoder } from '@ntnyq/gifkit'
   *
   * const encoder = new GifEncoder({ width: 1, height: 1 })
   * encoder.addFrame(Uint8Array.of(255, 0, 0, 255))
   * const bytes = encoder.finish()
   * console.log(encoder.finish() === bytes) // => true
   * ```
   */
  finish(): GifBytes {
    if (this.finished) {
      return this.finished
    }

    if (this.chunks.length === 1) {
      throw new RangeError('A GIF must contain at least one frame')
    }

    this.finished = joinBytes([...this.chunks, writeGifTrailer()])
    this.chunks = []

    return this.finished
  }

  /**
   * Starts an empty animation with the same settings and reusable work buffers
   *
   * @example
   *
   * ```typescript
   * import { GifEncoder } from '@ntnyq/gifkit'
   *
   * const encoder = new GifEncoder({ width: 1, height: 1 })
   * encoder.addFrame(Uint8Array.of(255, 0, 0, 255))
   * const first = encoder.finish()
   * encoder.reset()
   * encoder.addFrame(Uint8Array.of(0, 0, 255, 255))
   * const second = encoder.finish() // The second GIF contains one blue frame.
   * ```
   */
  reset() {
    this.encoder.reset()
    this.chunks = [this.header]
    this.finished = undefined
  }

  private checkOpen() {
    if (this.finished) {
      throw new Error(
        'The GIF is finished. Call reset() before adding another frame',
      )
    }
  }
}
