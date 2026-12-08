import { GIF_DISPOSALS, GIF_WORD_MAX } from '../../constants/gifFormat'
import type { GifEncoderOptions } from '../../types/encoder'
import type { GifDisposal, GifRect } from '../../types/gif'
import type { GifPalette } from '../../types/palette'
import { checkInteger, gifArea, paletteSize } from '../../utils/validation'

/**
 * Computes the bits needed to address the power-of-two padded table
 * @param palette - Tightly packed RGB color table
 * @returns At least one bit, since GIF tables contain at least two entries
 */
export function tableBits(palette: GifPalette): number {
  return Math.max(1, Math.ceil(Math.log2(palette.colors.length / 3)))
}

/**
 * Writes an unsigned GIF word in little-endian byte order
 * @param bytes - Destination byte array
 * @param offset - Position of the low byte
 * @param value - Validated unsigned 16-bit value
 */
function writeWord(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 255
  bytes[offset + 1] = value >>> 8
}

/**
 * Writes the GIF89a header, logical screen descriptor and optional global blocks
 * @param options - Logical screen dimensions, background, global palette and loop settings
 * @returns Owned bytes through the optional animation loop extension
 *
 * @example
 *
 * ```typescript
 * const header = writeGifHeader({ width: 1, height: 1 })
 * console.log(header.length) // => 13
 * ```
 */
export function writeGifHeader(
  options: GifEncoderOptions,
): Uint8Array<ArrayBuffer> {
  gifArea(options)
  const {
    globalPalette,
    loop = 'once',
    backgroundIndex = globalPalette?.transparentIndex ?? 0,
  } = options

  if (globalPalette) {
    checkInteger(
      backgroundIndex,
      0,
      paletteSize(globalPalette) - 1,
      'backgroundIndex',
    )
  } else if (options.backgroundIndex !== undefined) {
    throw new RangeError('backgroundIndex requires a global palette')
  }

  if (loop !== 'once') {
    checkInteger(loop, 0, GIF_WORD_MAX, 'loop')
  }

  const bits = globalPalette ? tableBits(globalPalette) : 0
  const tableLength = bits ? (1 << bits) * 3 : 0
  // The signature and screen descriptor take 13 bytes. The NETSCAPE2.0 loop extension takes 19.
  const bytes = new Uint8Array(13 + tableLength + (loop === 'once' ? 0 : 19))

  bytes.set([71, 73, 70, 56, 57, 97])
  writeWord(bytes, 6, options.width)
  writeWord(bytes, 8, options.height)
  bytes[10] = bits ? 0xf0 | (bits - 1) : 0x70
  bytes[11] = backgroundIndex

  if (globalPalette) {
    bytes.set(globalPalette.colors, 13)
  }

  if (loop !== 'once') {
    const offset = 13 + tableLength

    bytes.set(
      [
        0x21, 0xff, 11, 78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, 3, 1, 0, 0,
        0,
      ],
      offset,
    )
    writeWord(bytes, offset + 16, loop)
  }

  return bytes
}

/**
 * Writes the graphic control extension, image descriptor, optional palette and LZW minimum code size
 * @param rect - Frame bounds in logical canvas pixels
 * @param palette - Active RGB table for this image
 * @param hasLocalPalette - Whether to include the table in the image block
 * @param delay - Frame duration in centiseconds
 * @param disposal - Canvas operation applied after display
 * @param interlaced - Whether the image data uses four-pass row order
 * @param transparentIndex - Palette entry treated as transparent, if present
 * @returns Owned bytes ending with the minimum LZW code size
 *
 * @example
 *
 * ```typescript
 * const rect = { left: 0, top: 0, width: 1, height: 1 }
 * const palette = { colors: Uint8Array.of(255, 0, 0) }
 * const header = writeImageHeader(rect, palette, true, 10, 'keep', false, undefined)
 * console.log(header.at(-1)) // => 2
 * ```
 */
export function writeImageHeader(
  rect: GifRect,
  palette: GifPalette,
  hasLocalPalette: boolean,
  delay: number,
  disposal: GifDisposal,
  interlaced: boolean,
  transparentIndex: number | undefined,
): Uint8Array<ArrayBuffer> {
  const bits = tableBits(palette)
  const tableLength = hasLocalPalette ? (1 << bits) * 3 : 0
  const bytes = new Uint8Array(19 + tableLength)

  // The graphic control extension is followed by the image descriptor and its color table.
  bytes.set([
    0x21,
    0xf9,
    4,
    (GIF_DISPOSALS.indexOf(disposal) << 2) |
      Number(transparentIndex !== undefined),
  ])
  writeWord(bytes, 4, delay)
  bytes[6] = transparentIndex ?? 0
  bytes[8] = 0x2c
  writeWord(bytes, 9, rect.left)
  writeWord(bytes, 11, rect.top)
  writeWord(bytes, 13, rect.width)
  writeWord(bytes, 15, rect.height)
  bytes[17] =
    (interlaced ? 0x40 : 0) | (hasLocalPalette ? 0x80 | (bits - 1) : 0)

  if (hasLocalPalette) {
    bytes.set(palette.colors, 18)
  }

  // GIF uses a minimum LZW code size of two bits even for two-color images.
  bytes[18 + tableLength] = Math.max(2, bits)

  return bytes
}

/**
 * Writes the byte that terminates a GIF data stream
 * @returns An owned one-byte trailer
 *
 * @example
 *
 * ```typescript
 * console.log([...writeGifTrailer()]) // => [59]
 * ```
 */
export function writeGifTrailer(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(0x3b)
}
