import { expect, it } from 'vitest'
import { decodeLzw } from '../src/core/lzw/decodeLzw'
import { createLzwEncoder } from '../src/core/lzw/encodeLzw'
import { joinBytes } from '../src/utils/byteView'

it.each([2, 3, 4, 5, 6, 7, 8])(
  'measures LZW size exactly across code-width changes and dictionary resets (%s bits)',
  minimumSize => {
    let seed = 1
    const indices = Uint8Array.from({ length: 40_000 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0

      return seed >>> (32 - minimumSize)
    })
    const lzw = createLzwEncoder()

    for (const length of [1, 4, 15, 257, 2048, indices.length]) {
      const patch = indices.subarray(0, length)
      const encoded = joinBytes(lzw.encode(patch, minimumSize))

      expect(decodeLzw(encoded, 0, minimumSize, length)).toEqual(patch)
      expect(lzw.fits(patch, minimumSize, encoded.length - 1)).toBe(false)
      expect(lzw.fits(patch, minimumSize, encoded.length)).toBe(true)
      expect(lzw.fits(patch, minimumSize, encoded.length + 1)).toBe(true)
      expect(joinBytes(lzw.encode(patch, minimumSize))).toEqual(encoded)
    }
  },
)

it('copies overlapping LZW strings across a code-width change and sub-block boundary', () => {
  // Clear, literal 1, then entries 6, 7 and 8 produce runs of 1, 2, 3 and 4 pixels.
  const data = Uint8Array.of(1, 0x8c, 2, 0x8f, 0x05, 0)

  expect(decodeLzw(data, 0, 2, 10)).toEqual(new Uint8Array(10).fill(1))
  expect(() => decodeLzw(data, 0, 2, 9)).toThrow(/too many pixels/)
  expect(() => decodeLzw(data, 0, 2, 11)).toThrow(/too few pixels/)
})

it('rejects references to LZW entries that were cleared or never defined', () => {
  // Clear, 1, 6, clear, 6.
  const cleared = Uint8Array.of(2, 0x8c, 0x69, 0)
  // Clear, 1, 7 skips entry 6.
  const skipped = Uint8Array.of(2, 0xcc, 0x01, 0)

  expect(() => decodeLzw(cleared, 0, 2, 6)).toThrow(/Invalid GIF LZW code/)
  expect(() => decodeLzw(skipped, 0, 2, 3)).toThrow(/Invalid GIF LZW code/)
})

it.each([
  [223, 256],
  [224, 257],
  [225, 259],
])('accounts for GIF sub-block overhead at %s indices', (length, size) => {
  const indices = Uint8Array.from({ length }, (_, index) => index)
  const lzw = createLzwEncoder()

  expect(joinBytes(lzw.encode(indices, 8))).toHaveLength(size)
  expect(lzw.fits(indices, 8, size - 1)).toBe(false)
  expect(lzw.fits(indices, 8, size)).toBe(true)
})
