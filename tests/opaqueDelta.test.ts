import { expect, it } from 'vitest'
import { decodeGifFrame, decodeGifFrames, readGifInfo } from '../src/decode'
import { encodeGif } from '../src/index'

it('keeps the opaque patch when masking compresses worse', () => {
  const first = Uint8Array.from({ length: 64 * 4 }, (_, index) =>
    index % 4 === 3 ? 255 : 0,
  )

  first[0] = 255
  first[first.length - 4] = 255
  const second = first.slice()

  second[0] = 0
  second[second.length - 4] = 0
  const bytes = encodeGif([{ pixels: first }, { pixels: second }], {
    width: 64,
    height: 1,
    frameOptimization: 'opaque-delta',
  })

  expect(readGifInfo(bytes).frames[1]?.transparentIndex).toBeUndefined()
  expect(decodeGifFrame(bytes, 1).pixels).toEqual(new Uint8ClampedArray(second))
})

it.each([undefined, 1])(
  'masks unchanged pixels inside an opaque delta (%s)',
  transparentIndex => {
    const red = [255, 0, 0, 255]
    const green = [0, 255, 0, 255]
    const blue = [0, 0, 255, 255]
    const frames = [
      [...blue, ...red, ...green, ...green, ...blue],
      [...blue, ...green, ...green, ...red, ...blue],
      [...blue, ...green, ...blue, ...red, ...blue],
    ].map(pixels => ({
      pixels: Uint8Array.from(pixels),
      delayMs: 40,
    }))
    const bytes = encodeGif(frames, {
      width: 5,
      height: 1,
      frameOptimization: 'opaque-delta',
      ...(transparentIndex !== undefined && {
        globalPalette: {
          colors: Uint8Array.of(255, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 255),
          transparentIndex,
        },
      }),
    })

    const [first, second] = readGifInfo(bytes).frames

    expect(first?.transparentIndex).toBeUndefined()
    expect(second?.rect).toEqual({ left: 1, top: 0, width: 3, height: 1 })
    const anyIndex = expect.any(Number)

    expect(second?.transparentIndex).toEqual(transparentIndex ?? anyIndex)
    expect(decodeGifFrame(bytes, 1, { mode: 'patch' }).pixels).toEqual(
      Uint8ClampedArray.from([...green, 0, 0, 0, 0, ...red]),
    )
    expect([...decodeGifFrames(bytes)].map(frame => frame.pixels)).toEqual(
      frames.map(({ pixels }) => new Uint8ClampedArray(pixels)),
    )
  },
)

it.each([false, true])(
  'preserves all changed colors in a 256-entry palette (free slot: %s)',
  hasFreeSlot => {
    const reds = Array.from({ length: 256 }, (_, index) => index)
    const shifted = reds.map(red => (red + 1) & 255)

    if (hasFreeSlot) {
      shifted[0] = 2
    }

    const frames = [reds, shifted].map(row => ({
      pixels: Uint8Array.from(
        [...row.slice(0, 128), 1, ...row.slice(128)].flatMap(red => [
          red,
          0,
          0,
          255,
        ]),
      ),
    }))
    const bytes = encodeGif(frames, {
      width: 257,
      height: 1,
      frameOptimization: 'opaque-delta',
    })

    const second = readGifInfo(bytes).frames[1]

    expect(second?.rect.width).toBe(257)
    expect(typeof second?.transparentIndex).toBe(
      hasFreeSlot ? 'number' : 'undefined',
    )
    expect(
      decodeGifFrame(bytes, 1, { mode: 'patch' }).pixels[128 * 4 + 3],
    ).toBe(hasFreeSlot ? 0 : 255)
    expect([...decodeGifFrames(bytes)].map(frame => frame.pixels)).toEqual(
      frames.map(({ pixels }) => new Uint8ClampedArray(pixels)),
    )
  },
)
