import { expect, it } from 'vitest'
import { openGif } from '../src/core/decode/readGifInfo'
import { decodeGifFrame, decodeGifFrames, readGifInfo } from '../src/decode'
import {
  encodeGif,
  encodeGifFrameChunks,
  encodeGifTwoPass,
  GifEncoder,
  writeGifHeader,
  writeGifTrailer,
} from '../src/index'
import { quantizeGifPalette } from '../src/palette'
import { joinBytes } from '../src/utils/byteView'

const red = [255, 0, 0, 255]
const green = [0, 255, 0, 255]
const blue = [0, 0, 255, 255]
const clear = [0, 0, 0, 0]

function displayedFrames(gif: Uint8Array) {
  return [...decodeGifFrames(gif)].map(
    ({ pixels, delayMs, disposal, rect }) => ({
      pixels,
      delayMs,
      disposal,
      rect,
    }),
  )
}

it.each([
  {
    colorCount: 2,
    delays: [20, 40],
    decodedDelays: [20, 40],
    colors: [255, 0, 0, 0, 0, 255],
    padding: [],
  },
  {
    colorCount: 3,
    delays: [16, 16],
    decodedDelays: [20, 20],
    colors: [255, 0, 0, 0, 255, 0, 0, 0, 255],
    padding: [0, 0, 0],
  },
])(
  'assembles standalone image blocks with $colorCount global colors',
  ({ colorCount, delays, decodedDelays, colors, padding }) => {
    const options = {
      width: 2,
      height: 1,
      loop: 0,
      globalPalette: { colors: Uint8Array.from(colors) },
    } as const
    const frames = [
      { indices: Uint8Array.of(0, 0), delayMs: delays[0]! },
      {
        indices: Uint8Array.of(colorCount - 1),
        delayMs: delays[1]!,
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
    expect(info.globalPalette?.colors).toEqual(
      Uint8Array.of(...colors, ...padding),
    )
    expect(info.extensions.find(extension => extension.label === 0xfe)).toEqual(
      {
        label: 0xfe,
        beforeFrame: 1,
        blocks: [Uint8Array.of(65)],
      },
    )
    expect(
      [...decodeGifFrames(bytes)].map(({ pixels, delayMs }) =>
        [delayMs].concat(Array.from(pixels)),
      ),
    ).toEqual([
      [decodedDelays[0], ...red, ...red],
      [decodedDelays[1], ...red, ...blue],
    ])
  },
)

it('keeps indexed pixels and cumulative timing after rejecting an out-of-range index', () => {
  const globalPalette = { colors: Uint8Array.of(255, 0, 0, 0, 0, 255) }
  const encoder = new GifEncoder({ width: 1, height: 1, globalPalette })

  encoder.addIndexedFrame({ indices: Uint8Array.of(0), delayMs: 16 })
  expect(() =>
    encoder.addIndexedFrame({ indices: Uint8Array.of(2), delayMs: 16 }),
  ).toThrow(/outside its color table/)
  encoder.addIndexedFrame({ indices: Uint8Array.of(1), delayMs: 16 })

  expect(
    [...decodeGifFrames(encoder.finish())].map(({ pixels, delayMs }) => ({
      pixels: Array.from(pixels),
      delayMs,
    })),
  ).toEqual([
    { pixels: red, delayMs: 20 },
    { pixels: blue, delayMs: 10 },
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

it('reuses exact patch colors and keeps a local table for outlier colors', () => {
  const black = [0, 0, 0, 255]
  const yellow = [255, 255, 0, 255]
  const frames = [
    [red, red],
    [blue, blue],
    [red, red],
    [green, yellow],
    [red, red],
  ].map(([left, right]) => ({
    pixels: Uint8Array.from([
      ...left!,
      ...Array.from({ length: 62 }, () => black).flat(),
      ...right!,
    ]),
    delayMs: 1000 / 30,
    disposal: 'unspecified' as const,
  }))
  const options = { width: 64, height: 1, loop: 0, maxColors: 4 }
  const delta = encodeGif(frames, {
    ...options,
    frameOptimization: 'opaque-delta',
  })
  const bytes = encodeGifTwoPass(() => frames, options)
  const { screen, blocks } = openGif(bytes, undefined, true)
  const images = [...blocks].filter(block => block.kind === 'image')

  expect(bytes.length).toBeLessThan(delta.length)
  expect(screen.globalPalette).toBeDefined()
  expect(
    images.map(image => image.colors === screen.globalPalette?.colors),
  ).toEqual([true, true, true, false, true])
  expect(images[1]?.info.transparentIndex).toBeDefined()
  expect(readGifInfo(bytes).loop).toBe(0)
  expect(displayedFrames(bytes)).toEqual(displayedFrames(delta))
})

it('builds a shared palette from a repeatable source that reuses its pixel buffer', () => {
  const first = Uint8Array.from([...red, ...green])
  const second = Uint8Array.from([...green, ...blue])
  const options = { width: 2, height: 1, maxColors: 2 }
  let reads = 0

  function* frames() {
    reads++
    const pixels = new Uint8Array(first.length)

    for (const [index, source] of [first, second].entries()) {
      pixels.set(source)
      yield { pixels, delayMs: (index + 1) * 20 }
    }
  }

  const bytes = encodeGifTwoPass(frames, {
    ...options,
    paletteStrategy: 'shared',
  })
  const globalPalette = quantizeGifPalette([first, second], options)

  expect(reads).toBe(2)
  expect(bytes).toEqual(
    encodeGif(frames(), {
      ...options,
      frameOptimization: 'opaque-delta',
      globalPalette,
    }),
  )
  expect(readGifInfo(bytes).frames.map(frame => frame.delayMs)).toEqual([
    20, 40,
  ])
})

it.each(['hybrid', 'shared'] as const)(
  'validates the repeatable opaque frame source in %s mode',
  paletteStrategy => {
    const options = { width: 1, height: 1, paletteStrategy }
    const frame = { pixels: Uint8Array.from(red) }
    const iterator = [frame].values()

    expect(() => encodeGifTwoPass(() => iterator, options)).toThrow(
      /frame count/,
    )
    let pass = 0

    expect(() =>
      encodeGifTwoPass(
        () => (pass++ === 0 ? [frame] : [frame, frame]),
        options,
      ),
    ).toThrow(/frame count/)
    expect(() => encodeGifTwoPass(() => [], options)).toThrow(
      /at least one frame/,
    )
    expect(() =>
      encodeGifTwoPass(() => [{ pixels: Uint8Array.from(clear) }], options),
    ).toThrow(/opaque/)
    expect(() =>
      encodeGifTwoPass(
        () => [{ ...frame, disposal: 'restore-previous' }],
        options,
      ),
    ).toThrow(/disposal/)
  },
)

it('keeps the local table when a global table would add bytes', () => {
  const frames = [{ pixels: Uint8Array.from(red) }]
  const options = { width: 1, height: 1 }

  expect(encodeGifTwoPass(() => frames, options)).toEqual(
    encodeGif(frames, { ...options, frameOptimization: 'opaque-delta' }),
  )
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
    ].map((pixels, index) => ({
      pixels,
      delayMs: (index + 1) * 20,
    }))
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

it('rounds cumulative half-centiseconds without overflowing the maximum delay', () => {
  const frames = [33.3, 11.7, 655350, 0, 5].map(delayMs => ({
    pixels: Uint8Array.from(red),
    delayMs,
  }))
  const bytes = encodeGif(frames, { width: 1, height: 1 })

  expect(readGifInfo(bytes).frames.map(frame => frame.delayMs)).toEqual([
    30, 20, 655350, 0, 0,
  ])
})

it.each([
  { colors: new Uint8Array(257 * 3), error: /palette size/ },
  { colors: new Uint8Array(3), transparentIndex: 2, error: /transparentIndex/ },
])(
  'rejects invalid global palettes in standalone RGBA blocks ($error)',
  ({ error, ...globalPalette }) => {
    const frame = { pixels: Uint8Array.from(red) }

    expect(() =>
      encodeGifFrameChunks(frame, {
        width: 1,
        height: 1,
        globalPalette,
      }).next(),
    ).toThrow(error)
  },
)

it('reads RGBA frame metadata from prototype getters', () => {
  class Frame {
    pixels = Uint8Array.from(red)

    get delayMs() {
      return 120
    }

    get disposal() {
      return 'keep' as const
    }
  }

  const bytes = encodeGif([new Frame()], { width: 1, height: 1 })

  expect(readGifInfo(bytes).frames[0]).toMatchObject({
    delayMs: 120,
    disposal: 'keep',
  })
})
