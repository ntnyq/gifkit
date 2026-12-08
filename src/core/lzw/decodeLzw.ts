/**
 * Decodes an image's palette indices directly from GIF data sub-blocks
 * @param data - Source bytes containing the length-prefixed sub-blocks
 * @param offset - Byte offset of the first sub-block's length field
 * @param minimumSize - Minimum LZW code size in bits, from 2 to 8
 * @param length - Expected number of decoded indices
 * @returns Owned indices in encoded row order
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
  // GIF caps the dictionary at 12-bit codes. The stack unwinds prefix chains in reverse order.
  const prefixes = new Uint16Array(4096)
  const suffixes = new Uint8Array(4096)
  const stack = new Uint8Array(4097)
  const output = new Uint8Array(length)
  let available = end + 1
  let width = minimumSize + 1
  let previous = -1
  let first = 0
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
      available = end + 1
      width = minimumSize + 1
      previous = -1
      continue
    }

    if (code === end) {
      if (written !== length) {
        throw new Error('GIF LZW image has too few pixels')
      }

      return output
    }

    if (code > available || (previous < 0 && code >= clear)) {
      throw new Error('Invalid GIF LZW code')
    }

    let cursor = code
    let stackSize = 0

    // This code names the next entry, whose suffix is the first index of the previous string.
    if (code === available) {
      stack[stackSize++] = first
      cursor = previous
    }

    while (cursor >= clear) {
      stack[stackSize++] = suffixes[cursor]!
      cursor = prefixes[cursor]!
    }

    first = cursor
    stack[stackSize++] = first

    if (written + stackSize > length) {
      throw new Error('GIF LZW image has too many pixels')
    }

    while (stackSize) {
      output[written++] = stack[--stackSize]!
    }

    if (previous >= 0 && available < 4096) {
      prefixes[available] = previous
      suffixes[available++] = first

      if (available === 1 << width && width < 12) {
        width++
      }
    }

    previous = code
  }
}
