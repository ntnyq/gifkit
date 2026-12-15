import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'vitest'
import { readRgba } from '../tests/upstream/ffmpeg'

const fixture = process.env['GIFKIT_BENCH_PNG']

test.skipIf(!fixture)(
  'GIF encoding and decoding stages',
  { timeout: 0 },
  async ({ bench }) => {
    const width = Number(process.env['GIFKIT_BENCH_WIDTH'])
    const height = Number(process.env['GIFKIT_BENCH_HEIGHT'])
    const iterations = Number(process.env['GIFKIT_BENCH_RUNS'] ?? '100')

    assert.ok(
      fixture &&
        [width, height, iterations].every(
          value => Number.isSafeInteger(value) && value > 0,
        ),
      'Set GIFKIT_BENCH_PNG, GIFKIT_BENCH_WIDTH, and GIFKIT_BENCH_HEIGHT. GIFKIT_BENCH_RUNS must be a positive integer.',
    )

    const require = createRequire(import.meta.url)
    const {
      GifEncoder,
    }: typeof import('../src/index') = require('@ntnyq/gifkit')
    const {
      decodeGifFrame,
    }: typeof import('../src/decode') = require('@ntnyq/gifkit/decode')
    const {
      applyPalette,
      mapGifPalette,
      quantize,
      quantizeGifPalette,
    }: typeof import('../src/palette') = require('@ntnyq/gifkit/palette')
    const frames = readRgba(fixture, width, height)
    const { value: pixels } = await frames.next()

    try {
      assert.ok((await frames.next()).done)
    } finally {
      await frames.return()
    }

    assert.ok(pixels)

    const options = { iterations, time: 0, warmup: false }
    let palette = quantizeGifPalette(pixels)

    await bench('Quantize RGBA', () => {
      palette = quantizeGifPalette(pixels)
    }).run(options)

    let indices = mapGifPalette(pixels, palette, { width, height })

    await bench('Map pixels to palette', () => {
      indices = mapGifPalette(pixels, palette, { width, height })
    }).run(options)

    const encoder = new GifEncoder({ width, height })
    let bytes: Uint8Array | undefined

    await bench('Encode indexed frame', () => {
      encoder.reset()
      encoder.addIndexedFrame({ indices, palette })
      bytes = encoder.finish()
    }).run(options)

    assert.ok(bytes?.length)
    const encoded = bytes

    await bench('Decode indexed frame to RGBA', () => {
      decodeGifFrame(encoded, 0)
    }).run(options)

    await bench('Map with Floyd-Steinberg dithering', () => {
      mapGifPalette(pixels, palette, {
        width,
        height,
        colorDither: 'floyd-steinberg',
      })
    }).run(options)

    const rgb = quantize(pixels, 256, { format: 'rgb444' })

    await bench('Apply standalone RGB palette', () => {
      applyPalette(pixels, rgb, 'rgb444')
    }).run(options)
  },
)
