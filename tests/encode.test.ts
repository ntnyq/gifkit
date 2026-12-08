import { expect, it } from 'vitest'
import { decodeGifFrame, decodeGifFrames, readGifInfo } from '../src/decode'
import {
  encodeGif,
  encodeGifFrameChunks,
  GifEncoder,
  writeGifHeader,
  writeGifTrailer,
} from '../src/index'
import { joinBytes } from '../src/utils/byteView'

const red = [255, 0, 0, 255]
const green = [0, 255, 0, 255]
const blue = [0, 0, 255, 255]
const clear = [0, 0, 0, 0]

it('assembles standalone image blocks with a shared header and custom extension', () => {
  const options = {
    width: 2,
    height: 1,
    loop: 0,
    globalPalette: { colors: Uint8Array.of(255, 0, 0, 0, 0, 255) },
  } as const
  const frames = [
    { indices: Uint8Array.of(0, 0), delayMs: 20 },
    {
      indices: Uint8Array.of(1),
      delayMs: 40,
      rect: { left: 1, top: 0, width: 1, height: 1 },
    },
  ]
  const bytes = joinBytes([
    writeGifHeader(options),
    ...encodeGifFrameChunks(frames[0]!, options),
    Uint8Array.of(0x21, 0xfe, 1, 65, 0),
    ...encodeGifFrameChunks(frames[1]!, options),
    writeGifTrailer(),
  ])
  const info = readGifInfo(bytes)

  expect(info.loop).toBe(0)
  expect(info.extensions.find(extension => extension.label === 0xfe)).toEqual({
    label: 0xfe,
    beforeFrame: 1,
    blocks: [Uint8Array.of(65)],
  })
  expect(
    [...decodeGifFrames(bytes)].map(({ pixels, delayMs }) =>
      [delayMs].concat(Array.from(pixels)),
    ),
  ).toEqual([
    [20, ...red, ...red],
    [40, ...red, ...blue],
  ])
})

it('consumes RGBA immediately, rounds cumulative timing, and resets with owned output', () => {
  const encoder = new GifEncoder({ width: 1, height: 1, loop: 3 })
  const pixels = Uint8Array.from(red)

  encoder.addFrame(pixels, { delayMs: 1000 / 30 })
  pixels.set(green)
  encoder.addFrame(pixels, { delayMs: 1000 / 30 })
  pixels.set(blue)
  encoder.addFrame(pixels, { delayMs: 1000 / 30 })

  const bytes = encoder.finish()

  expect(encoder.finish()).toBe(bytes)
  expect(() => encoder.addFrame(pixels)).toThrow(/reset/)
  encoder.reset()
  encoder.addFrame(pixels)
  expect(decodeGifFrame(encoder.finish(), 0).pixels).toEqual(
    Uint8ClampedArray.from(blue),
  )

  expect(readGifInfo(bytes).loop).toBe(3)
  expect(
    [...decodeGifFrames(bytes)].map(frame =>
      [frame.delayMs].concat(Array.from(frame.pixels)),
    ),
  ).toEqual([
    [30, ...red],
    [40, ...green],
    [30, ...blue],
  ])
})

it('removes the previous object when encoding full-canvas binary transparency', () => {
  const bytes = encodeGif(
    [
      { pixels: Uint8Array.from([...red, ...clear]) },
      { pixels: Uint8Array.from([...clear, ...blue]) },
    ],
    { width: 2, height: 1, loop: 0 },
  )

  expect(readGifInfo(bytes).loop).toBe(0)
  expect(
    [...decodeGifFrames(bytes)].map(frame => Array.from(frame.pixels)),
  ).toEqual([
    [...red, ...clear],
    [...clear, ...blue],
  ])
})

it('crops opaque frames by displayed colors and preserves identical-frame delays', () => {
  const first = Uint8Array.from([...red, ...green, ...blue])
  const second = Uint8Array.from([...red, ...blue, ...blue])
  const bytes = encodeGif(
    [
      { pixels: first, delayMs: 20 },
      { pixels: second, delayMs: 40 },
      { pixels: second, delayMs: 50 },
    ],
    { width: 3, height: 1, frameOptimization: 'opaque-delta' },
  )
  const info = readGifInfo(bytes)

  expect(info.frames.map(frame => frame.rect)).toEqual([
    { left: 0, top: 0, width: 3, height: 1 },
    { left: 1, top: 0, width: 1, height: 1 },
    { left: 0, top: 0, width: 1, height: 1 },
  ])
  expect(info.frames.map(frame => frame.delayMs)).toEqual([20, 40, 50])
  expect(decodeGifFrame(bytes, 2).pixels).toEqual(new Uint8ClampedArray(second))
  expect(() =>
    encodeGif([{ pixels: Uint8Array.from(clear) }], {
      width: 1,
      height: 1,
      frameOptimization: 'opaque-delta',
    }),
  ).toThrow(/opaque/)
})

it.each([false, true])(
  'crops transparent frames with a shared palette: %s',
  useGlobalPalette => {
    const first = Uint8Array.from([
      ...clear,
      ...clear,
      ...clear,
      ...clear,
      ...clear,
      ...red,
      ...clear,
      ...clear,
      ...clear,
    ])
    const second = Uint8Array.from([
      ...blue,
      ...clear,
      ...clear,
      ...blue,
      ...clear,
      ...clear,
      ...clear,
      ...clear,
      ...clear,
    ])
    const frames = [
      first,
      second,
      new Uint8Array(36),
      Uint8Array.from([
        ...blue,
        ...blue,
        ...blue,
        ...blue,
        ...blue,
        ...blue,
        ...blue,
        ...blue,
        ...blue,
      ]),
    ].map((pixels, index) => ({ pixels, delayMs: (index + 1) * 20 }))
    const options = {
      width: 3,
      height: 3,
      frameOptimization: 'transparent-bounds',
      loop: 0,
      ...(useGlobalPalette && {
        globalPalette: {
          colors: Uint8Array.of(255, 0, 0, 0, 0, 0, 0, 0, 255),
          transparentIndex: 1,
        },
      }),
    } as const
    const bytes = encodeGif(frames, options)

    expect(readGifInfo(bytes).frames.map(frame => frame.rect)).toEqual([
      { left: 2, top: 1, width: 1, height: 1 },
      { left: 0, top: 0, width: 1, height: 2 },
      { left: 0, top: 0, width: 1, height: 1 },
      { left: 0, top: 0, width: 3, height: 3 },
    ])
    expect(
      [...decodeGifFrames(bytes)].map(({ pixels, delayMs }) => ({
        pixels,
        delayMs,
      })),
    ).toEqual(
      frames.map(({ pixels, delayMs }) => ({
        pixels: new Uint8ClampedArray(pixels),
        delayMs,
      })),
    )
    expect(() =>
      encodeGif([{ pixels: first, disposal: 'keep' }], options),
    ).toThrow(/restore-background/)
    expect(() => encodeGif([{ indices: Uint8Array.of(0) }], options)).toThrow(
      /requires RGBA/,
    )
  },
)

it('crops using mapped transparency after alpha dithering', () => {
  const pixels = Uint8Array.of(
    0,
    0,
    0,
    0,
    255,
    0,
    0,
    165,
    255,
    0,
    0,
    165,
    0,
    0,
    0,
    0,
  )
  const options = {
    width: 4,
    height: 1,
    alphaDither: 'floyd-steinberg',
  } as const
  const full = encodeGif([{ pixels }], options)
  const cropped = encodeGif([{ pixels }], {
    ...options,
    frameOptimization: 'transparent-bounds',
  })

  expect(readGifInfo(cropped).frames[0]?.rect).toEqual({
    left: 1,
    top: 0,
    width: 1,
    height: 1,
  })
  expect(decodeGifFrame(cropped, 0).pixels).toEqual(
    decodeGifFrame(full, 0).pixels,
  )
})
