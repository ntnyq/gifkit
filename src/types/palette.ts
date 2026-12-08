import type { GifDither } from './gif'

/**
 * RGB channels in byte order
 */
export type RgbColor = readonly [red: number, green: number, blue: number]

/**
 * RGBA channels in byte order
 */
export type RgbaColor = readonly [
  red: number,
  green: number,
  blue: number,
  alpha: number,
]

/**
 * A color in a standalone RGB or RGBA palette
 */
export type PaletteColor = RgbColor | RgbaColor

/**
 * Channel precision used to group pixels into quantization histogram bins
 */
export type PaletteFormat = 'rgb565' | 'rgb444' | 'rgba4444'

/**
 * Controls standalone color quantization, including optional RGBA output
 */
export interface QuantizeOptions {
  /**
   * Histogram precision. RGBA4444 produces four channels per palette entry.
   *
   * @default 'rgb565'
   */
  format?: PaletteFormat
  /**
   * Set output alpha to 0 at or below the given cutoff, and 255 above it. Use
   * `true` for a cutoff of 127. Applies only to RGBA4444.
   */
  oneBitAlpha?: boolean | number
  /**
   * Clear opacity and replace RGB channels for RGBA entries at or below
   * `clearAlphaThreshold`.
   *
   * @default true
   */
  clearAlpha?: boolean
  /**
   * Inclusive alpha cutoff for clearing RGB channels. Applies only to RGBA4444.
   *
   * @default 0
   */
  clearAlphaThreshold?: number
  /**
   * Byte used for all three RGB channels when clearing an RGBA entry.
   *
   * @default 0
   */
  clearAlphaColor?: number
}

/**
 * Per-channel rounding for in-place RGBA preprocessing
 */
export interface PrequantizeOptions {
  /**
   * RGB rounding step in bytes. Zero or one preserves the original channels.
   *
   * @default 5
   */
  roundRGB?: number
  /**
   * Alpha rounding step in bytes. Zero or one preserves the original channel.
   *
   * @default 10
   */
  roundAlpha?: number
  /**
   * Binary alpha cutoff applied after rounding. Use `true` for 127.
   */
  oneBitAlpha?: boolean | number
}

/**
 * GIF color table and optional transparent entry
 */
export interface GifPalette {
  /**
   * Tightly packed RGB triplets for 1 to 256 entries. Encoding pads the table
   * to a power of two.
   */
  colors: Uint8Array
  /**
   * Zero-based table entry reserved for pixels written as transparent
   */
  transparentIndex?: number
}

/**
 * Quantization and palette mapping options
 */
export interface GifColorOptions {
  /**
   * Maximum palette size from 2 to 256 entries, including any transparent entry
   *
   * @default 256
   */
  maxColors?: number
  /**
   * Error diffusion applied separately to each RGB channel during palette
   * mapping
   *
   * @default 'none'
   */
  colorDither?: GifDither
  /**
   * Error diffusion applied to partial alpha before choosing binary
   * transparency
   *
   * @default 'none'
   */
  alphaDither?: GifDither
  /**
   * Alpha cutoff from 0 to 255. Values below it become transparent after any
   * alpha dithering. A threshold of zero disables transparency.
   *
   * @default 128
   */
  alphaThreshold?: number
  /**
   * Whether the source RGB channels already include alpha. When true, RGB
   * values are used as supplied and no background color is blended in.
   * Explicitly set false to blend straight-alpha pixels over a white default
   * tint.
   */
  premultipliedAlpha?: boolean
  /**
   * Background RGB channels from 0 to 255 for straight-alpha pixels that
   * survive transparency mapping. Takes precedence over `matte`.
   */
  tint?: RgbColor
  /**
   * Background RGB channels from 0 to 255 used to flatten pixels that survive
   * transparency mapping
   */
  matte?: RgbColor
}
