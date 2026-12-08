import { expect, it } from 'vitest'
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

      expect(lzw.fits(patch, minimumSize, encoded.length - 1)).toBe(false)
      expect(lzw.fits(patch, minimumSize, encoded.length)).toBe(true)
      expect(lzw.fits(patch, minimumSize, encoded.length + 1)).toBe(true)
      expect(joinBytes(lzw.encode(patch, minimumSize))).toEqual(encoded)
    }
  },
)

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
