/**
 * Hash slots for at most 4096 GIF dictionary codes, leaving room for linear probing
 */
const HASH_SIZE = 8192

/**
 * Finds a matching or empty slot using the upper 13 bits of a multiplicative hash
 */
function findSlot(dictionary: Uint32Array, key: number): number {
  let slot = Math.imul(key, 0x9e3779b1) >>> 19
  let entry = dictionary[slot]!

  while (entry !== 0 && entry >>> 12 !== key) {
    slot = (slot + 1) & (HASH_SIZE - 1)
    entry = dictionary[slot]!
  }

  return slot
}

/**
 * Reuses the LZW dictionary and block buffer between frames
 * @returns Encoding and size checks for nonempty index data. Finish consuming encoded chunks before reuse.
 *
 * @example
 *
 * ```typescript
 * const lzw = createLzwEncoder()
 * const chunks = [...lzw.encode(Uint8Array.of(0), 2)]
 * console.log(chunks.flatMap(chunk => [...chunk])) // => [2, 68, 1, 0]
 * ```
 */
export function createLzwEncoder() {
  // Pack the 20-bit prefix/suffix key and the 12-bit code in the same slot.
  const dictionary = new Uint32Array(HASH_SIZE)
  const blocks = new Uint8Array(16 * 1024)

  function* encode(indices: Uint8Array, minimumSize: number) {
    dictionary.fill(0)
    const clear = 1 << minimumSize
    const end = clear + 1
    let available = end + 1
    let width = minimumSize + 1
    let prefix = indices[0]!
    let bits = clear
    let bitCount = width
    let blockStart = 0
    let length = 1

    // GIF codes are packed least-significant bit first in up to 255-byte data blocks.
    for (let index = 1; index < indices.length; index++) {
      const suffix = indices[index]!
      const key = (prefix << 8) | suffix
      const slot = findSlot(dictionary, key)
      const entry = dictionary[slot]!

      if (entry !== 0) {
        prefix = entry & 4095
        continue
      }

      bits |= prefix << bitCount
      bitCount += width

      // The decoder adds a dictionary entry one code later than the encoder.
      if (available === 1 << width && width < 12) {
        width++
      }

      // Emit a clear code once the 12-bit dictionary is full.
      if (available < 4096) {
        dictionary[slot] = (key << 12) | available++
      } else {
        bits |= clear << bitCount
        bitCount += width
        dictionary.fill(0)
        available = end + 1
        width = minimumSize + 1
      }

      prefix = suffix

      while (bitCount >= 8) {
        blocks[length++] = bits & 255
        bits >>>= 8
        bitCount -= 8

        if (length - blockStart === 256) {
          blocks[blockStart] = 255

          if (length === blocks.length) {
            yield blocks.slice()
            length = 0
          }

          blockStart = length++
        }
      }
    }

    bits |= prefix << bitCount
    bitCount += width

    if (available === 1 << width && width < 12) {
      width++
    }

    bits |= end << bitCount
    bitCount += width

    while (bitCount > 0) {
      blocks[length++] = bits & 255
      bits >>>= 8
      bitCount -= 8

      if (length - blockStart === 256) {
        blocks[blockStart] = 255

        if (length === blocks.length) {
          yield blocks.slice()
          length = 0
        }

        blockStart = length++
      }
    }

    // An empty pending block already acts as the required zero-length terminator.
    blocks[blockStart] = length - blockStart - 1

    if (length - blockStart !== 1) {
      if (length === blocks.length) {
        yield blocks.slice()
        length = 0
      }

      blocks[length++] = 0
    }

    yield blocks.slice(0, length)
  }

  /**
   * Checks the exact compressed size without writing codes or sub-blocks
   */
  function fits(
    indices: Uint8Array,
    minimumSize: number,
    maxBytes: number,
  ): boolean {
    // Reserve the terminator and the length byte for each complete or partial sub-block.
    const maxBits = Math.floor(((maxBytes - 1) * 255) / 256) * 8

    dictionary.fill(0)
    const clear = 1 << minimumSize
    const firstCode = clear + 2
    const initialWidth = minimumSize + 1
    let available = firstCode
    let width = initialWidth
    let prefix = indices[0]!
    let bits = width

    for (let index = 1; index < indices.length; index++) {
      const suffix = indices[index]!
      const key = (prefix << 8) | suffix
      const slot = findSlot(dictionary, key)
      const entry = dictionary[slot]!

      if (entry !== 0) {
        prefix = entry & 4095
        continue
      }

      bits += width

      if (bits > maxBits) {
        return false
      }

      if (available === 1 << width && width < 12) {
        width++
      }

      if (available < 4096) {
        dictionary[slot] = (key << 12) | available++
      } else {
        bits += width
        dictionary.fill(0)
        available = firstCode
        width = initialWidth
      }

      prefix = suffix
    }

    // Count the last prefix at the current width and the end code at the next width.
    bits += width

    if (available === 1 << width && width < 12) {
      width++
    }

    return bits + width <= maxBits
  }

  return {
    encode,
    fits,
  }
}
