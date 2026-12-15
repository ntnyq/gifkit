import { expect, it } from 'vitest'
import {
  applyPalette,
  mapGifPalette,
  nearestColor,
  nearestColorIndex,
  nearestColorIndexWithDistance,
  prequantize,
  quantize,
  quantizeGifPalette,
  snapColorsToPalette,
} from '../src/palette'
import type { PaletteColor } from '../src/palette'

const clear = [0, 0, 0, 0]

it('honors standalone histogram formats and maps exact colors in offset views', () => {
  const pixels = Uint8Array.of(0, 0, 0, 255, 8, 0, 0, 128, 15, 0, 0, 0)

  expect(quantize(pixels, 2, { format: 'rgb444' })).toEqual([[8, 0, 0]])
  expect(quantize(pixels, 2, { format: 'rgb565' })).toEqual([
    [0, 0, 0],
    [12, 0, 0],
  ])
  expect(quantize(pixels, 1, { format: 'rgba4444' })).toEqual([[8, 0, 0, 128]])

  const padded = Uint8Array.of(99, 16, 0, 0, 31, 16, 0, 0, 16, 99)
  const image = padded.subarray(1, -1)

  expect(quantize(image, 2, { format: 'rgba4444' })).toEqual([[16, 0, 0, 24]])
  const palette = [
    [16, 0, 0, 16],
    [16, 0, 0, 31],
  ] as const

  expect(applyPalette(image, palette, 'rgba4444')).toEqual(Uint8Array.of(1, 0))
  expect(applyPalette(image, palette, 'rgb444')).toEqual(Uint8Array.of(0, 0))
})

it('quantizes binary alpha and optionally clears the RGB channels', () => {
  const pixels = Uint8Array.of(10, 20, 30, 0, 40, 50, 60, 128, 70, 80, 90, 129)
  const options = {
    format: 'rgba4444',
    oneBitAlpha: 128,
    clearAlphaColor: 9,
  } as const

  expect(quantize(pixels, 3, options)).toEqual([
    [9, 9, 9, 0],
    [70, 80, 90, 255],
  ])
  expect(quantize(pixels, 3, { ...options, clearAlpha: false })).toEqual([
    [10, 20, 30, 0],
    [40, 50, 60, 0],
    [70, 80, 90, 255],
  ])
  expect(quantize(pixels, 3, { ...options, oneBitAlpha: 0 })).toEqual([
    [9, 9, 9, 0],
    [40, 50, 60, 255],
    [70, 80, 90, 255],
  ])
  expect(
    quantize(pixels, 3, {
      ...options,
      oneBitAlpha: false,
      clearAlphaThreshold: 128,
    }),
  ).toEqual([
    [9, 9, 9, 0],
    [70, 80, 90, 129],
  ])
})

it('finds and snaps standalone palette colors and prequantizes only the supplied view', () => {
  const palette: PaletteColor[] = [
    [0, 0, 0, 10],
    [3, 0, 0, 255],
  ]
  const pixel = [2, 0, 0, 10] as const

  expect(nearestColor(palette, pixel)).toBe(palette[0])
  expect(
    nearestColorIndex(palette, pixel, (a, b) => Math.abs(a[0] - b[0])),
  ).toBe(1)
  expect(nearestColorIndexWithDistance(palette, pixel)).toEqual([0, 4])
  expect(nearestColorIndexWithDistance([], pixel)).toEqual([-1, Infinity])
  snapColorsToPalette(palette, [
    [4, 0, 0],
    [50, 0, 0],
  ])
  expect(palette).toEqual([
    [0, 0, 0, 10],
    [4, 0, 0, 255],
  ])

  const padded = Uint8Array.of(99, 13, 15, 18, 126, 99)

  prequantize(padded.subarray(1, -1), { oneBitAlpha: true })
  expect(padded).toEqual(Uint8Array.of(99, 15, 15, 20, 255, 99))
})

it('chooses the first color when palette entries are equally close', () => {
  const palette = [
    [0, 0, 0],
    [4, 0, 0, 255],
  ] as const
  const pixel = [2, 0, 0] as const

  expect(nearestColor(palette, pixel)).toBe(palette[0])
  expect(nearestColorIndex(palette, pixel)).toBe(0)
  expect(nearestColorIndexWithDistance(palette, pixel)).toEqual([0, 4])
})

it('reserves a palette index for an entirely transparent image', () => {
  const pixels = Uint8Array.of(12, 34, 56, 0, 78, 90, 12, 127)
  const size = { width: 2, height: 1 }
  const palette = quantizeGifPalette(pixels)

  expect(palette.transparentIndex).toBeDefined()
  expect(Array.from(mapGifPalette(pixels, palette, size))).toEqual([
    palette.transparentIndex,
    palette.transparentIndex,
  ])
  expect(() => mapGifPalette(pixels, { colors: palette.colors }, size)).toThrow(
    /Transparent pixels require a transparent palette index/,
  )
})

it('blends straight-alpha colors over the tint in quantization and mapping', () => {
  const pixels = Uint8Array.of(
    240,
    20,
    0,
    128,
    240,
    20,
    0,
    127,
    240,
    20,
    0,
    255,
  )
  const options = { tint: [0, 40, 200] as const }
  const palette = quantizeGifPalette(pixels, options)
  const indices = mapGifPalette(pixels, palette, {
    ...options,
    width: 3,
    height: 1,
  })
  const [blended, transparent, opaque] = indices

  expect(transparent).toBe(palette.transparentIndex)
  expect(
    Array.from(palette.colors.subarray(blended! * 3, blended! * 3 + 3)),
  ).toEqual([120, 30, 100])
  expect(
    Array.from(palette.colors.subarray(opaque! * 3, opaque! * 3 + 3)),
  ).toEqual([240, 20, 0])
  expect(palette.colors).toEqual(quantizeGifPalette([pixels], options).colors)
})

it('uses already-premultiplied RGB as supplied and defaults explicit straight alpha to white', () => {
  const pixels = Uint8Array.of(100, 20, 0, 128)
  const tint = [0, 0, 0] as const
  const colors = Uint8Array.of(100, 20, 0, 50, 10, 0)

  expect(
    quantizeGifPalette(pixels, { tint, premultipliedAlpha: true }).colors,
  ).toEqual(colors.subarray(0, 3))
  expect(
    quantizeGifPalette(pixels, { premultipliedAlpha: false }).colors,
  ).toEqual(Uint8Array.of(177, 137, 127))
  const size = { width: 1, height: 1 }

  expect(
    mapGifPalette(
      pixels,
      { colors },
      { ...size, tint, premultipliedAlpha: true },
    ),
  ).toEqual(Uint8Array.of(0))
  expect(mapGifPalette(pixels, { colors }, { ...size, tint })).toEqual(
    Uint8Array.of(1),
  )
  expect(() => quantizeGifPalette(pixels, { tint: [0, 0, 256] })).toThrow(
    /tint channel/,
  )
})

it('maps exact colors within the same histogram bin and reserves one transparent index', () => {
  const pixels = Uint8Array.from([
    1,
    2,
    3,
    255,
    2,
    2,
    3,
    255,
    2,
    2,
    3,
    255,
    ...clear,
  ])
  const palette = quantizeGifPalette([pixels], { maxColors: 3 })

  expect(palette.transparentIndex).toBe(0)
  expect(palette.colors).toEqual(Uint8Array.of(0, 0, 0, 1, 2, 3, 2, 2, 3))
  expect(mapGifPalette(pixels, palette, { width: 4, height: 1 })).toEqual(
    Uint8Array.of(1, 2, 2, 0),
  )
})

it.each(['floyd-steinberg', 'atkinson', 'stucki'] as const)(
  'diffuses color and alpha with %s',
  algorithm => {
    const pixels = new Uint8Array(8 * 8 * 4)

    for (let offset = 0; offset < pixels.length; offset += 4) {
      pixels.set([130, 130, 130, 140], offset)
    }

    const palette = {
      colors: Uint8Array.of(0, 0, 0, 255, 255, 255, 0, 0, 0),
      transparentIndex: 2,
    }
    const plain = mapGifPalette(pixels, palette, { width: 8, height: 8 })
    const color = mapGifPalette(pixels, palette, {
      width: 8,
      height: 8,
      colorDither: algorithm,
    })
    const alpha = mapGifPalette(pixels, palette, {
      width: 8,
      height: 8,
      alphaDither: algorithm,
    })

    expect(new Set(plain)).toEqual(new Set([1]))
    expect(new Set(color)).toEqual(new Set([0, 1]))
    expect(new Set(alpha)).toEqual(new Set([1, 2]))
  },
)

it.each([
  ['floyd-steinberg', '1212002102020210'],
  ['atkinson', '1120020211200212'],
  ['stucki', '1020120121020021'],
] as const)(
  'discards %s errors outside narrow rows when reusing error buffers',
  (algorithm, expected) => {
    const pixels = Uint8Array.from({ length: 2 * 8 * 4 }, (_, i) =>
      i % 4 === 3 ? 150 : (i * 73 + 89) % 256,
    )
    const palette = {
      colors: Uint8Array.of(0, 0, 0, 255, 255, 255, 0, 0, 0),
      transparentIndex: 2,
    }
    const indices = mapGifPalette(pixels, palette, {
      width: 2,
      height: 8,
      colorDither: algorithm,
      alphaDither: algorithm,
    })

    expect(indices.join('')).toBe(expected)
  },
)

it('keeps the lowest opaque index for ties at color cell boundaries', () => {
  const pixels = Uint8Array.of(32, 16, 32, 255, 33, 16, 32, 255, 32, 16, 32, 0)
  const palette = {
    colors: Uint8Array.of(32, 16, 32, 31, 16, 32, 33, 16, 32, 31, 16, 32),
    transparentIndex: 0,
  }

  expect(mapGifPalette(pixels, palette, { width: 3, height: 1 })).toEqual(
    Uint8Array.of(1, 2, 0),
  )
})

it('preserves fractional RGB distances after mapping many distinct colors', () => {
  const palette: PaletteColor[] = [
    [10.9, 0, 0],
    [10, 0, 0],
    ...Array.from({ length: 6 }, (_, index) => [255, index, 255] as const),
  ]
  const pixels = new Uint8Array(4097 * 4)

  for (let i = 0; i < 4096; i++) {
    pixels.set([i >>> 8, i & 255, 127, 255], i * 4)
  }

  pixels.set([10, 0, 0, 255], 4096 * 4)
  expect(applyPalette(pixels, palette).at(-1)).toBe(1)
})

it('matches full palette scans with both GIF and standalone RGB distances', () => {
  let random = 452845

  function byte() {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0

    return random >>> 24
  }

  const colors = Uint8Array.from({ length: 256 * 3 }, byte)
  const pixels = Uint8Array.from({ length: 96 * 32 * 4 }, (_, index) =>
    index % 4 === 3 ? 255 : byte(),
  )
  const actual = mapGifPalette(pixels, { colors }, { width: 96, height: 32 })
  const expectedIndices = new Uint8Array(actual.length)
  const palette = Array.from({ length: 256 }, (_, index) => {
    const offset = index * 3

    return [colors[offset]!, colors[offset + 1]!, colors[offset + 2]!] as const
  })
  const expectedRgb = new Uint8Array(actual.length)

  for (let index = 0; index < actual.length; index++) {
    const pixel = index * 4
    let expected = 0
    let best = Infinity
    let bestRgb = Infinity

    for (let entry = 0; entry < colors.length; entry += 3) {
      const dr = pixels[pixel]! - colors[entry]!
      const dg = pixels[pixel + 1]! - colors[entry + 1]!
      const db = pixels[pixel + 2]! - colors[entry + 2]!
      const error = 2 * dr * dr + 3 * dg * dg + db * db
      const rgb = dr * dr + dg * dg + db * db

      if (rgb < bestRgb) {
        expectedRgb[index] = entry / 3
        bestRgb = rgb
      }

      if (error < best) {
        expected = entry / 3
        best = error
      }
    }

    expectedIndices[index] = expected
  }

  expect(actual).toEqual(expectedIndices)
  expect(applyPalette(pixels, palette)).toEqual(expectedRgb)
})
