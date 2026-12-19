import { expect, it } from 'vitest'
import { decodeGifFrame, decodeGifFrames, readGifInfo } from '../src/decode'
import type { GifPalette } from '../src/decode'
import { encodeGif, GifEncoder } from '../src/index'
import { joinBytes } from '../src/utils/byteView'

const red = [255, 0, 0, 255]
const green = [0, 255, 0, 255]
const blue = [0, 0, 255, 255]

const gif87aHeader = Uint8Array.of(
  ...new TextEncoder().encode('GIF87a'),
  1,
  0,
  1,
  0,
  0x80,
  0,
  0,
  255,
  0,
  0,
  0,
  0,
  255,
)
const onePixelImage = Uint8Array.of(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0)

it('reads GIF87a frames without a graphic control extension', () => {
  const bytes = joinBytes([
    gif87aHeader,
    onePixelImage,
    Uint8Array.of(2, 2, 0x44, 0x01, 0, 0x3b),
  ])
  const frame = {
    index: 0,
    rect: { left: 0, top: 0, width: 1, height: 1 },
    delayMs: 0,
    disposal: 'unspecified',
    interlaced: false,
  }

  expect(readGifInfo(bytes)).toMatchObject({
    version: '87a',
    width: 1,
    height: 1,
    loop: 'once',
    frames: [frame],
    extensions: [],
  })
  expect(decodeGifFrame(bytes, 0)).toEqual({
    ...frame,
    width: 1,
    height: 1,
    pixels: Uint8ClampedArray.from(red),
  })
})

it('seeks past an image with missing LZW data only in patch mode', () => {
  const bytes = joinBytes([
    gif87aHeader,
    onePixelImage,
    Uint8Array.of(2, 0),
    onePixelImage,
    Uint8Array.of(2, 2, 0x4c, 0x01, 0, 0x3b),
  ])

  expect(readGifInfo(bytes).frames.map(frame => frame.index)).toEqual([0, 1])
  expect([
    ...decodeGifFrames(bytes, {
      mode: 'patch',
      startFrame: 1,
      endFrameExclusive: 2,
    }),
  ]).toMatchObject([{ index: 1, pixels: Uint8ClampedArray.from(blue) }])
  expect(() => decodeGifFrame(bytes, 1)).toThrow(/Truncated GIF LZW image/)
})

it('preserves offsets, global palettes, disposal and independent output in both decode modes', () => {
  const palette: GifPalette = {
    colors: Uint8Array.from([
      ...red.slice(0, 3),
      ...green.slice(0, 3),
      ...blue.slice(0, 3),
    ]),
  }
  const rect = { left: 1, top: 0, width: 1, height: 1 }
  const encoder = new GifEncoder({
    width: 2,
    height: 1,
    globalPalette: palette,
    backgroundIndex: 1,
  })

  encoder.addIndexedFrame({ indices: Uint8Array.of(0, 0) })
  encoder.addIndexedFrame({
    indices: Uint8Array.of(2),
    rect,
    disposal: 'restore-previous',
  })
  encoder.addIndexedFrame({
    indices: Uint8Array.of(0),
    rect,
    disposal: 'restore-background',
  })
  encoder.addIndexedFrame({
    indices: Uint8Array.of(2),
    rect: { ...rect, left: 0 },
  })
  const bytes = encoder.finish()

  const frames = [
    ...decodeGifFrames(bytes, { startFrame: 1, endFrameExclusive: 4 }),
  ]

  expect(frames.map(frame => Array.from(frame.pixels))).toEqual([
    [...red, ...blue],
    [...red, ...red],
    [...blue, ...green],
  ])
  expect(decodeGifFrame(bytes, 1, { mode: 'patch' })).toMatchObject({
    rect,
    width: 1,
    height: 1,
    pixels: Uint8ClampedArray.from(blue),
  })
  frames[0]!.pixels.fill(0)
  expect(frames[1]!.pixels).toEqual(Uint8ClampedArray.from([...red, ...red]))
})

it('handles interlaced input, long LZW dictionaries and offset byte views', () => {
  const width = 127
  const height = 251
  const palette = { colors: new Uint8Array(256 * 3) }

  for (let index = 0; index < 256; index++) {
    palette.colors[index * 3] = index
  }

  const indices = new Uint8Array(width * height)
  let seed = 123

  for (let index = 0; index < indices.length; index++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    indices[index] = seed >>> 24
  }

  const bytes = encodeGif([{ indices, palette, interlaced: true }], {
    width,
    height,
  })
  const buffer = new Uint8Array(bytes.length + 11)

  buffer.set(bytes, 5)
  const frame = decodeGifFrame(new DataView(buffer.buffer, 5, bytes.length), 0)

  expect(frame.interlaced).toBe(true)
  expect(frame.pixels.filter((_, index) => index % 4 === 0)).toEqual(
    new Uint8ClampedArray(indices),
  )
})

it('reads zero bytes as extension payload and keeps extension positions', () => {
  const bytes = encodeGif([{ pixels: Uint8Array.from(red) }], {
    width: 1,
    height: 1,
  })
  const comment = Uint8Array.of(0x21, 0xfe, 3, 65, 0, 66, 1, 0, 0)
  const withComment = joinBytes([
    bytes.subarray(0, -1),
    comment,
    bytes.subarray(-1),
  ])

  expect(readGifInfo(withComment).extensions.at(-1)).toEqual({
    label: 0xfe,
    beforeFrame: 1,
    blocks: [Uint8Array.of(65, 0, 66), Uint8Array.of(0)],
  })
  expect(decodeGifFrame(withComment, 0).pixels).toEqual(
    Uint8ClampedArray.from(red),
  )
  expect(() => readGifInfo(withComment.subarray(0, -2))).toThrow(
    /end|Truncated/,
  )
})

it('applies resource limits and supports lazy patch ranges', () => {
  const bytes = encodeGif(
    [{ pixels: Uint8Array.from(red) }, { pixels: Uint8Array.from(green) }],
    { width: 1, height: 1 },
  )

  expect(() => readGifInfo(bytes, { maxFrames: 1 })).toThrow(/maxFrames/)
  expect(() =>
    decodeGifFrame(bytes, 0, { limits: { maxCanvasPixels: 0 } }),
  ).toThrow(/maxCanvasPixels/)
  expect(() =>
    decodeGifFrame(bytes, 1, { limits: { maxDecodedPixels: 1 } }),
  ).toThrow(/maxDecodedPixels/)
  expect(
    decodeGifFrame(bytes, 1, { mode: 'patch', limits: { maxDecodedPixels: 1 } })
      .pixels,
  ).toEqual(Uint8ClampedArray.from(green))
  expect(() => decodeGifFrame(bytes, 2)).toThrow(/does not exist/)
  expect([
    ...decodeGifFrames(bytes, { startFrame: 1, endFrameExclusive: 1 }),
  ]).toEqual([])
})

it('budgets retained extension payloads and blocks independently of image data', () => {
  const gif = encodeGif([{ pixels: Uint8Array.from(red), delayMs: 20 }], {
    width: 1,
    height: 1,
  })
  const bytes = joinBytes([
    gif.subarray(0, -1),
    Uint8Array.of(0x21, 0xfe, 2, 65, 66, 1, 67, 0),
    Uint8Array.of(0x21, 0xfe, 0),
    gif.subarray(-1),
  ])

  expect(
    readGifInfo(bytes, {
      maxExtensionBytes: 7,
      maxExtensionBlocks: 6,
    }).extensions.map(({ blocks }) => blocks.length),
  ).toEqual([1, 2, 0])
  expect(() => readGifInfo(bytes, { maxExtensionBytes: 6 })).toThrow(
    /maxExtensionBytes/,
  )
  expect(() => readGifInfo(bytes, { maxExtensionBlocks: 5 })).toThrow(
    /maxExtensionBlocks/,
  )
  expect(() => readGifInfo(bytes, { maxExtensionBytes: 3 })).toThrow(
    /maxExtensionBytes/,
  )
  expect(
    decodeGifFrame(bytes, 0, {
      limits: { maxExtensionBytes: 0, maxExtensionBlocks: 0 },
    }),
  ).toMatchObject({ delayMs: 20, pixels: Uint8ClampedArray.from(red) })
})

it('uses the global background only for opaque initialization and disposal', () => {
  const rect = { left: 0, top: 0, width: 1, height: 1 }
  const frame = {
    indices: Uint8Array.of(0),
    rect,
    disposal: 'restore-background',
  } as const
  const bytes = encodeGif(
    [
      frame,
      { ...frame, rect: { ...rect, left: 1 }, transparentIndex: 2 },
      frame,
    ],
    {
      width: 2,
      height: 1,
      globalPalette: { colors: Uint8Array.of(255, 0, 0, 0, 255, 0, 0, 0, 255) },
      backgroundIndex: 1,
    },
  )

  expect(
    [...decodeGifFrames(bytes)].map(image => Array.from(image.pixels)),
  ).toEqual([
    [...red, ...green],
    [...green, ...red],
    [...red, 0, 0, 0, 0],
  ])
})
