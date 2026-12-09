import type { GifBytes, GifDisposal, GifLoop, GifRect, GifSize } from './gif'
import type { GifPalette } from './palette'

/**
 * A GIF buffer or a view that selects the GIF's exact byte range
 */
export type GifByteSource = ArrayBufferLike | ArrayBufferView

/**
 * Optional resource limits checked while parsing or decoding
 */
export interface GifDecodeLimits {
  /**
   * Maximum logical canvas area in pixels, checked from the screen descriptor
   *
   * @default Infinity
   */
  maxCanvasPixels?: number
  /**
   * Maximum number of image blocks the parser may visit
   *
   * @default Infinity
   */
  maxFrames?: number
  /**
   * Cumulative pixel budget, including prerequisite frames for compositing.
   * Each decoded image costs the greater of its patch area and output area.
   *
   * @default Infinity
   */
  maxDecodedPixels?: number
  /**
   * Maximum total bytes in extension payloads retained by `readGifInfo()`
   *
   * @default Infinity
   */
  maxExtensionBytes?: number
  /**
   * Maximum combined number of extensions and their payload blocks retained by
   * `readGifInfo()`. An extension with no payload still counts once.
   *
   * @default Infinity
   */
  maxExtensionBlocks?: number
}

/**
 * Selects the shape of decoded frames
 */
export interface GifDecodeOptions {
  /**
   * RGBA output layout. Composited frames cover the logical canvas, while
   * patches cover the image rectangle.
   *
   * @default 'composited'
   */
  mode?: 'composited' | 'patch'
  /**
   * Resource limits for the job
   */
  limits?: GifDecodeLimits
}

/**
 * Options for lazy frame iteration
 */
export interface GifDecodeFramesOptions extends GifDecodeOptions {
  /**
   * Zero-based index of the first frame to yield
   *
   * @default 0
   */
  startFrame?: number
  /**
   * Zero-based exclusive bound. Omit to iterate through the end of the GIF.
   */
  endFrameExclusive?: number
}

/**
 * Metadata for an image block
 */
export interface GifFrameInfo {
  /**
   * Zero-based position in the GIF
   */
  index: number
  /**
   * Logical canvas region
   */
  rect: GifRect
  /**
   * Frame duration in milliseconds. A missing graphic control extension yields
   * zero.
   */
  delayMs: number
  /**
   * How the canvas changes after the frame. A missing graphic control extension
   * yields `'unspecified'`.
   */
  disposal: GifDisposal
  /**
   * Index whose pixels leave the underlying canvas intact
   */
  transparentIndex?: number
  /**
   * Whether the encoded image uses four-pass interlacing
   */
  interlaced: boolean
}

/**
 * A GIF extension and its position relative to image blocks
 */
export interface GifExtension {
  /**
   * Extension label byte
   */
  label: number
  /**
   * Number of image blocks preceding this extension
   */
  beforeFrame: number
  /**
   * Payloads in original sub-block order
   */
  blocks: GifBytes[]
}

/**
 * Logical screen, frame metadata, and extensions from a GIF
 */
export interface GifInfo extends GifSize {
  /**
   * GIF format revision
   */
  version: '87a' | '89a'
  /**
   * Animation repeat count
   */
  loop: GifLoop
  /**
   * Global color table if present
   */
  globalPalette?: GifPalette
  /**
   * Logical background index when it refers to an entry in the global table
   */
  backgroundIndex?: number
  /**
   * Image blocks in file order
   */
  frames: GifFrameInfo[]
  /**
   * Extension blocks in file order
   */
  extensions: GifExtension[]
}

/**
 * An owned RGBA frame in patch or composited dimensions
 */
export interface GifDecodedFrame extends GifFrameInfo, GifSize {
  /**
   * Owned, tightly packed RGBA pixels in row order, compatible with `ImageData`
   */
  pixels: Uint8ClampedArray<ArrayBuffer>
}
