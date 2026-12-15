/* oxlint-disable eslint/no-await-in-loop -- Release each fixture and its decoder before loading the next one. */

import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { encodeGif } from '@ntnyq/gifkit'
import {
  decodeGifFrame,
  decodeGifFrames,
  readGifInfo,
} from '@ntnyq/gifkit/decode'
import type { GifFrameInfo } from '@ntnyq/gifkit/decode'
import {
  applyPalette,
  mapGifPalette,
  quantize,
  quantizeGifPalette,
} from '@ntnyq/gifkit/palette'
import { compareRgba, gifInput, readRgba } from './ffmpeg.ts'

const [gifenc, modernGif] = process.argv.slice(2)

if (!gifenc || !modernGif) {
  throw new Error(
    'Usage: node tests/upstream/verify.ts <gifenc checkout> <modern-gif checkout>',
  )
}

async function checkReference(file: string, bytes: Uint8Array) {
  const info = readGifInfo(bytes)
  const frames = decodeGifFrames(bytes)
  let index = 0

  for await (const reference of readRgba(
    file,
    info.width,
    info.height,
    gifInput,
  )) {
    const { value: frame, done } = frames.next()

    assert.ok(!done, `Missing frame ${index}`)
    const { alphaMismatches, squaredError } = compareRgba(
      reference,
      frame.pixels,
    )

    assert.equal(alphaMismatches, 0, `Incorrect alpha in frame ${index}`)
    assert.equal(squaredError, 0, `Incorrect colors in frame ${index}`)
    index++
  }

  assert.equal(index, info.frames.length)
  assert.equal(frames.next().done, true)

  return info
}

function* indexedPatches(bytes: Uint8Array) {
  for (const frame of decodeGifFrames(bytes, { mode: 'patch' })) {
    const { pixels, rect, delayMs, disposal, interlaced, width, height } = frame
    const palette = quantizeGifPalette(pixels)
    const indices = mapGifPalette(pixels, palette, { width, height })

    yield { rect, delayMs, disposal, interlaced, palette, indices }
  }
}

function frameLayout({ delayMs, rect, disposal, interlaced }: GifFrameInfo) {
  return {
    delayMs,
    rect,
    disposal,
    interlaced,
  }
}

function rgbPsnr(opaque: number, squaredError: number) {
  return 10 * Math.log10((255 ** 2 * opaque * 3) / squaredError)
}

async function checkModernFixtures(directory: string, scratch: string) {
  const files = (await readdir(directory))
    .filter(file => file.endsWith('.gif'))
    .toSorted()

  assert.equal(files.length, 12)

  for (const file of files) {
    const original = join(directory, file)
    const bytes = await readFile(original)
    const info = await checkReference(original, bytes)
    const { width, height, loop, globalPalette, backgroundIndex } = info
    const start = Math.floor(info.frames.length / 2)

    assert.deepEqual(
      decodeGifFrame(bytes, start),
      decodeGifFrames(bytes, { startFrame: start }).next().value,
    )

    const encoded = encodeGif(indexedPatches(bytes), {
      width,
      height,
      loop,
      ...(globalPalette && { globalPalette }),
      ...(backgroundIndex !== undefined && { backgroundIndex }),
    })
    const roundtrip = join(scratch, file)

    await writeFile(roundtrip, encoded)
    const reencodedInfo = await checkReference(roundtrip, encoded)

    assert.equal(reencodedInfo.width, width)
    assert.equal(reencodedInfo.height, height)
    assert.equal(reencodedInfo.loop, loop)
    assert.deepEqual(reencodedInfo.globalPalette, globalPalette)
    assert.equal(reencodedInfo.backgroundIndex, backgroundIndex)
    assert.deepEqual(
      reencodedInfo.frames.map(frameLayout),
      info.frames.map(frameLayout),
    )
    const originalFrames = decodeGifFrames(bytes)

    for (const frame of decodeGifFrames(encoded)) {
      const originalFrame = originalFrames.next()

      assert.ok(!originalFrame.done, 'Re-encoded GIF has an extra frame')
      const difference = compareRgba(originalFrame.value.pixels, frame.pixels)

      assert.equal(difference.alphaMismatches, 0)
      assert.equal(difference.squaredError, 0)
    }

    assert.equal(originalFrames.next().done, true)
    console.log(
      `modern-gif ${file}: ${info.frames.length} frames, pixels and frame metadata verified`,
    )
  }
}

async function checkModernCompression(directory: string, scratch: string) {
  const bytes = await readFile(join(directory, 'test10.gif'))
  const { width, height, loop, frames } = readGifInfo(bytes)
  const maxColors = 64

  function* samples() {
    for (const { pixels } of decodeGifFrames(bytes)) {
      yield pixels
    }
  }

  function* rgbaFrames() {
    for (const { pixels, delayMs } of decodeGifFrames(bytes)) {
      yield { pixels, delayMs }
    }
  }

  const globalPalette = quantizeGifPalette(samples(), { maxColors })
  const compressed = encodeGif(rgbaFrames(), {
    width,
    height,
    loop,
    globalPalette,
  })
  const target = join(scratch, 'test10-max-colors.gif')

  await writeFile(target, compressed)
  const info = await checkReference(target, compressed)

  assert.ok(info.globalPalette)
  assert.ok(info.globalPalette.colors.length / 3 <= maxColors)
  assert.ok(
    compressed.length < bytes.length,
    'Re-encoding should reduce the fixture size',
  )
  assert.equal(info.loop, loop)
  assert.deepEqual(
    info.frames.map(frame => frame.delayMs),
    frames.map(frame => frame.delayMs),
  )

  let worstPsnr = Infinity
  const originals = samples()

  for (const { pixels } of decodeGifFrames(compressed)) {
    const original = originals.next()

    assert.ok(!original.done)
    const { opaque, alphaMismatches, squaredError } = compareRgba(
      original.value,
      pixels,
    )

    assert.equal(alphaMismatches, 0)
    worstPsnr = Math.min(worstPsnr, rgbPsnr(opaque, squaredError))
  }

  assert.ok(
    worstPsnr >= 40,
    `Expected at least 40 dB per frame, got ${worstPsnr}`,
  )
  console.log(
    `modern-gif test10.gif: RGBA re-encode with ${maxColors} colors, ${worstPsnr.toFixed(2)} dB minimum RGB PSNR, ${bytes.length} → ${compressed.length} bytes`,
  )
}

async function checkGifencExample(directory: string, scratch: string) {
  const expected = join(directory, 'output', 'test.gif')
  const fixture = await readFile(expected)
  const dimensions = await checkReference(expected, fixture)
  const { width, height } = dimensions
  const png = join(directory, 'fixtures', 'baboon.png')
  const pngFrames = readRgba(png, width, height)
  const reference = await pngFrames.next()

  assert.equal((await pngFrames.next()).done, true)
  assert.ok(reference.value)
  const format = 'rgb444'
  const palette = quantize(reference.value, 256, { format })
  const indices = applyPalette(reference.value, palette, format)
  const bytes = encodeGif([{ indices }], {
    width,
    height,
    globalPalette: { colors: Uint8Array.from(palette.flat()) },
    loop: 0,
  })
  const file = join(scratch, basename(png) + '.gif')

  await writeFile(file, bytes)
  const info = await checkReference(file, bytes)
  const difference = compareRgba(
    reference.value,
    decodeGifFrame(bytes, 0).pixels,
  )
  const psnr = rgbPsnr(difference.opaque, difference.squaredError)

  assert.equal(info.frames.length, 1)
  assert.equal(info.loop, dimensions.loop)
  assert.equal(difference.alphaMismatches, 0)
  assert.ok(psnr >= 30, `Expected at least 30 dB on baboon.png, got ${psnr}`)
  console.log(
    `gifenc baboon.png: frame verified, ${psnr.toFixed(2)} dB RGB PSNR`,
  )
}

async function checkTransparentCropping(scratch: string) {
  const width = 12
  const height = 8
  const frames = [1, 37, -1, -2, 94].map(position => {
    const pixels = new Uint8Array(width * height * 4)

    if (position === -2) {
      for (let index = 0; index < pixels.length; index += 4) {
        pixels.set([0, 0, 255, 255], index)
      }
    } else if (position >= 0) {
      pixels.set([255, 0, 0, 255], position * 4)
    }

    return {
      pixels,
      delayMs: 100,
    }
  })
  const bytes = encodeGif(frames, {
    width,
    height,
    loop: 0,
    frameOptimization: 'transparent-bounds',
  })
  const file = join(scratch, 'transparent-bounds.gif')

  await writeFile(file, bytes)
  const info = await checkReference(file, bytes)

  assert.deepEqual(
    info.frames.map(({ rect }) => [
      rect.left,
      rect.top,
      rect.width,
      rect.height,
    ]),
    [
      [1, 0, 1, 1],
      [1, 3, 1, 1],
      [0, 0, 1, 1],
      [0, 0, width, height],
      [10, 7, 1, 1],
    ],
  )

  for (const { index, pixels } of decodeGifFrames(bytes)) {
    assert.deepEqual(pixels, new Uint8ClampedArray(frames[index]!.pixels))
  }

  console.log(
    'Transparent cropping: moving, empty and opaque frames match FFmpeg',
  )
}

const scratch = await mkdtemp(join(tmpdir(), 'gifkit-upstream-'))

try {
  await checkGifencExample(join(gifenc, 'test'), scratch)
  await checkTransparentCropping(scratch)
  const directory = join(modernGif, 'test', 'assets')

  await checkModernFixtures(directory, scratch)
  await checkModernCompression(directory, scratch)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
