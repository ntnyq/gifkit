/**
 * Owned GIF bytes, suitable for transfer or for writing to a sink
 */
export type GifBytes = Uint8Array<ArrayBuffer>

/**
 * Tightly packed 8-bit RGBA pixels
 */
export type GifRgbaPixels = Uint8Array | Uint8ClampedArray

/**
 * A single play (`'once'`), infinite looping (`0`), or 1 to 65535 additional
 * plays
 */
export type GifLoop = 'once' | number

/**
 * How the canvas is prepared for the next frame
 */
export type GifDisposal =
  | 'unspecified'
  | 'keep'
  | 'restore-background'
  | 'restore-previous'

/**
 * Supported error-diffusion kernels
 */
export type GifDither = 'none' | 'floyd-steinberg' | 'atkinson' | 'stucki'

/**
 * Dimensions in pixels
 */
export interface GifSize {
  /**
   * Width in pixels
   */
  width: number
  /**
   * Height in pixels
   */
  height: number
}

/**
 * A frame's region on the logical canvas
 */
export interface GifRect extends GifSize {
  /**
   * Horizontal offset in pixels from the canvas's left edge
   */
  left: number
  /**
   * Vertical offset in pixels from the canvas's top edge
   */
  top: number
}
