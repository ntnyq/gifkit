/**
 * Decodes an image's palette indices directly from GIF data sub-blocks
 * @param data - GIF bytes whose sub-block boundaries were checked by the reader
 * @param offset - Byte offset of the first sub-block's length field
 * @param minimumSize - Minimum LZW code size in bits, from 2 to 8
 * @param length - Expected number of decoded indices
 * @returns Owned indices in encoded row order
 * @throws {Error} If the minimum code size or a dictionary reference is invalid,
 *   or the decoded pixel count differs from the expected length
 *
 * @example
 *
 * ```typescript
 * const blocks = Uint8Array.of(2, 0x44, 0x01, 0)
 * console.log([...decodeLzw(blocks, 0, 2, 1)]) // => [0]
 * ```
 */
export function decodeLzw(
  data: Uint8Array,
  offset: number,
  minimumSize: number,
  length: number,
): Uint8Array<ArrayBuffer> {
  if (minimumSize < 2 || minimumSize > 8) {
    throw new Error('Invalid GIF LZW minimum code size')
  }

  const clear = 1 << minimumSize
  const end = clear + 1
  // Each entry spans a decoded string and the first byte of the next one.
  // GIF codes use at most 12 bits, so code 4095 needs a boundary at slot 4096.
  const starts = new Uint32Array(4097)
  const output = new Uint8Array(length)
  // After a clear, the first data code must be a literal. Each decoded
  // string makes one more dictionary code available until the table fills.
  let available = end
  let width = minimumSize + 1
  let written = 0
  let bits = 0
  let bitCount = 0
  let remaining = 0

  while (true) {
    while (bitCount < width) {
      if (remaining === 0) {
        remaining = data[offset++]!

        if (remaining === 0) {
          // Some encoders omit the end code. Accept the terminator after all expected pixels.
          if (written === length) {
            return output
          }

          throw new Error('Truncated GIF LZW image')
        }
      }

      bits |= data[offset++]! << bitCount
      bitCount += 8
      remaining--
    }

    const code = bits & ((1 << width) - 1)

    bits >>>= width
    bitCount -= width

    if (code === clear) {
      available = end
      width = minimumSize + 1
      continue
    }

    if (code === end) {
      if (written !== length) {
        throw new Error('GIF LZW image has too few pixels')
      }

      return output
    }

    if (code > available) {
      throw new Error('Invalid GIF LZW code')
    }

    // The first literal after a clear establishes the start of the first entry.
    if (available < 4096) {
      starts[++available] = written

      if (available === 1 << width && width < 12) {
        width++
      }
    }

    if (code < clear) {
      if (written === length) {
        throw new Error('GIF LZW image has too many pixels')
      }

      output[written++] = code
      continue
    }

    let source = starts[code]!
    const last = starts[code + 1]!

    // The next string's first byte is part of this entry, so last is inclusive.
    if (written + (last - source) >= length) {
      throw new Error('GIF LZW image has too many pixels')
    }

    // Copy forward inclusively. For a newly defined code the final byte
    // overlaps the first byte we just wrote.
    while (source <= last) {
      output[written++] = output[source++]!
    }
  }
}
