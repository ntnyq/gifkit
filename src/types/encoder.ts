import type {
  GifBytes,
  GifDisposal,
  GifLoop,
  GifRect,
  GifRgbaPixels,
  GifSize,
} from './gif'
import type { GifColorOptions, GifPalette } from './palette'

/**
 * Options shared by all frames of an encoding job
 */
export interface GifEncoderOptions extends GifSize, GifColorOptions {
  /**
   * Playback count encoded through the loop extension
   *
   * @default 'once'
   */
  loop?: GifLoop
  /**
   * Color table used for RGBA mapping and for indexed frames without a local
   * palette
   */
  globalPalette?: GifPalette
  /**
   * Background entry in the global table. A global palette is required to set
   * this field.
   *
   * @default The global palette's transparent index when present, otherwise 0
   */
  backgroundIndex?: number
  /**
   * Crop fully opaque RGBA frames to changed displayed colors with
   * `'opaque-delta'`, or crop transparent borders from full-canvas RGBA frames
   * with `'transparent-bounds'`. The latter requires restore-background
   * disposal.
   *
   * @default 'none'
   */
  frameOptimization?: 'none' | 'opaque-delta' | 'transparent-bounds'
}

/**
 * Settings for two-pass opaque delta encoding
 */
export interface GifTwoPassEncoderOptions extends GifSize, GifColorOptions {
  /**
   * Playback count encoded through the loop extension
   *
   * @default 'once'
   */
  loop?: GifLoop
  /**
   * Reuse exact patch colors where possible with 'hybrid', or quantize one
   * palette for every frame with 'shared'
   *
   * @default 'hybrid'
   */
  paletteStrategy?: 'hybrid' | 'shared'
}

/**
 * Timing and disposal of one frame
 */
export interface GifFrameOptions {
  /**
   * Frame duration in milliseconds, from 0 to 655350. Encoding rounds
   * cumulative timing to centiseconds.
   *
   * @default 0
   */
  delayMs?: number
  /**
   * How to prepare the canvas after displaying this frame
   *
   * @default 'restore-background' for regular RGBA frames and 'keep' for indexed or opaque-delta frames
   */
  disposal?: GifDisposal
}

/**
 * A full-canvas RGBA frame
 */
export interface GifRgbaFrame extends GifFrameOptions {
  /**
   * Tightly packed full-canvas RGBA pixels in row order
   */
  pixels: GifRgbaPixels
}

/**
 * An already mapped GIF frame
 */
export interface GifIndexedFrame extends GifFrameOptions {
  /**
   * One palette index per pixel in the frame rectangle, in ordinary row order
   */
  indices: Uint8Array
  /**
   * Image region in logical canvas coordinates
   *
   * @default The full logical canvas at (0, 0)
   */
  rect?: GifRect
  /**
   * Local color table, falling back to the global table when omitted
   */
  palette?: GifPalette
  /**
   * Per-frame override of the table's transparent index
   *
   * @default The selected palette's transparent index, if present
   */
  transparentIndex?: number
  /**
   * Whether the encoder writes the input rows in GIF's four-pass interlace
   * order
   *
   * @default false
   */
  interlaced?: boolean
}

/**
 * Any supported frame input
 */
export type GifFrame = GifRgbaFrame | GifIndexedFrame

/**
 * A synchronous or asynchronous sequence of frames
 */
export type GifFrameSource = Iterable<GifFrame> | AsyncIterable<GifFrame>

/**
 * Consumes an owned GIF byte chunk and may apply backpressure
 *
 * @param chunk - The next chunk in file order, which the sink may retain or
 *   transfer
 * @returns A promise when the writer should wait before continuing
 */
export type GifChunkWriter = (chunk: GifBytes) => void | Promise<void>
