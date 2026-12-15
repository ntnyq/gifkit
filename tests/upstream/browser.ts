/* oxlint-disable eslint/no-await-in-loop -- Decode one native frame at a time so its video buffer can be closed before reading another. */

import { GifEncoder, encodeGif } from '@ntnyq/gifkit'
import { encodeGifImages, readGifImage } from '@ntnyq/gifkit/browser'
import { decodeGifFrame, readGifInfo } from '@ntnyq/gifkit/decode'
import { mapGifPalette, quantizeGifPalette } from '@ntnyq/gifkit/palette'
import {
  decodeGifFramesInWorker,
  encodeGifInWorker,
} from '@ntnyq/gifkit/worker'
// oxlint-disable-next-line import/default -- Vite supplies the Worker constructor for this query.
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'
import { sketch } from './sketch.js'

function check(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

const width = 1024
const height = 1024
const fps = 30
const totalFrames = fps * 5
const options = { width, height, loop: 0 }
const render = sketch()

function* canvasFrames() {
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })

  check(context, 'Could not create the 2D canvas context')

  for (let index = 0; index < totalFrames; index++) {
    render({ context, width, height, playhead: index / totalFrames })
    yield {
      pixels: context.getImageData(0, 0, width, height).data,
      delayMs: 1000 / fps,
    }
  }
}

async function checkCanvas() {
  const start = performance.now()
  const local = encodeGif(canvasFrames(), options)
  const encodeMs = performance.now() - start
  const parallelStart = performance.now()
  let lastProgress = 0
  const parallel = await encodeGifInWorker(canvasFrames(), {
    ...options,
    workerCount: 4,
    createWorker: () => new GifWorker(),
    inputOwnership: 'transfer',
    onProgress({ completedFrames }) {
      check(completedFrames === lastProgress + 1, 'Unexpected progress order')
      lastProgress = completedFrames
    },
  })
  const workerMs = performance.now() - parallelStart

  check(lastProgress === totalFrames, 'Worker progress is incomplete')
  check(
    local.length === parallel.length &&
      local.every((byte, index) => byte === parallel[index]),
    'Worker and local output differ',
  )
  const info = readGifInfo(parallel)

  check(
    info.width === width && info.height === height,
    'Canvas dimensions differ',
  )
  check(
    info.frames.length === totalFrames && info.loop === 0,
    'Unexpected frame count or loop',
  )
  check(
    info.frames.reduce((time, frame) => time + frame.delayMs, 0) === 5000,
    'Unexpected total duration',
  )

  const decoder = new ImageDecoder({ type: 'image/gif', data: parallel })

  try {
    const workerFrames = decodeGifFramesInWorker(parallel, {
      createWorker: () => new GifWorker(),
      mode: 'patch',
      startFrame: 75,
      endFrameExclusive: 76,
    })
    const workerFrame = await workerFrames.next()

    check(
      !workerFrame.done && (await workerFrames.next()).done,
      'Unexpected worker frame range',
    )
    check(workerFrame.value.index === 75, 'Unexpected worker frame index')

    for (const index of [0, 75, 149]) {
      const { image } = await decoder.decode({ frameIndex: index })

      try {
        const native = await readGifImage(image)
        const decoded =
          index === workerFrame.value.index
            ? workerFrame.value
            : decodeGifFrame(parallel, index, { mode: 'patch' })

        check(
          native.width === decoded.width &&
            native.height === decoded.height &&
            native.pixels.every(
              (value, offset) => value === decoded.pixels[offset],
            ),
          `Incorrect decoded pixels at frame ${index}`,
        )
      } finally {
        image.close()
      }
    }
  } finally {
    decoder.close()
  }

  return {
    frames: totalFrames,
    encodeMs,
    workerMs,
    bytes: parallel.length,
  }
}

async function checkBrowserImages() {
  const canvas = new OffscreenCanvas(2, 1)
  const canvasContext = canvas.getContext('2d')

  check(canvasContext, 'Could not create the image frame canvas')
  const context = canvasContext
  const positions = [0, 1, -1]
  const tint = [0, 40, 200] as const

  function* images() {
    for (const position of positions) {
      context.clearRect(0, 0, 2, 1)

      if (position >= 0) {
        context.fillStyle = '#f0140080'
        context.fillRect(position, 0, 1, 1)
      }

      yield { data: canvas, delayMs: 100 }
    }
  }

  const cropOptions = {
    width: 2,
    height: 1,
    frameOptimization: 'transparent-bounds',
    tint,
  } as const
  const bytes = await encodeGifImages(images(), cropOptions)
  const worker = await encodeGifInWorker(
    (async function* () {
      for (const frame of images()) {
        const { pixels } = await readGifImage(frame.data)

        yield { pixels, delayMs: frame.delayMs }
      }
    })(),
    { ...cropOptions, workerCount: 2, createWorker: () => new GifWorker() },
  )

  check(
    bytes.length === worker.length &&
      bytes.every((byte, index) => byte === worker[index]),
    'Transparent worker output differs',
  )

  const { frames } = readGifInfo(bytes)

  check(
    frames.length === positions.length &&
      frames.every(
        ({ rect }, index) =>
          rect.width === 1 && rect.left === Math.max(0, positions[index]!),
      ),
    'Transparent frame cropping differs',
  )
  const decoder = new ImageDecoder({ type: 'image/gif', data: bytes })

  try {
    for (const [frameIndex, position] of positions.entries()) {
      const { image } = await decoder.decode({ frameIndex })

      try {
        const { pixels } = await readGifImage(image)

        check(
          pixels[3] === (position === 0 ? 255 : 0) &&
            pixels[7] === (position === 1 ? 255 : 0),
          'Transparent frame leaves pixels outside the current object',
        )

        if (position >= 0) {
          const offset = position * 4

          check(
            Math.abs(pixels[offset]! - 120) <= 1 &&
              pixels[offset + 1] === 30 &&
              pixels[offset + 2] === 100,
            'Tinted pixels differ',
          )
        }
      } finally {
        image.close()
      }
    }
  } finally {
    decoder.close()
  }
}

async function benchmarkFixture() {
  const image = await readGifImage(
    new URL('/007-transparent.png', location.href),
  )
  const repeats = 100
  const fixtureSize = { width: image.width, height: image.height }
  const start = performance.now()
  let palette

  for (let iteration = 0; iteration < repeats; iteration++) {
    palette = quantizeGifPalette(image.pixels)
  }

  const mappedAt = performance.now()

  check(palette, 'Fixture palette was not generated')
  let indices

  for (let iteration = 0; iteration < repeats; iteration++) {
    indices = mapGifPalette(image.pixels, palette, fixtureSize)
  }

  const encodedAt = performance.now()

  check(indices, 'Fixture pixels were not mapped')
  const encoder = new GifEncoder(fixtureSize)

  for (let iteration = 0; iteration < repeats; iteration++) {
    encoder.reset()
    encoder.addIndexedFrame({ indices, palette })
    encoder.finish()
  }

  const finishedAt = performance.now()
  const { pixels } = decodeGifFrame(encoder.finish(), 0)

  check(
    palette.transparentIndex !== undefined,
    'Expected a transparent palette entry',
  )

  for (let offset = 3; offset < pixels.length; offset += 4) {
    const expected = image.pixels[offset]! < 128 ? 0 : 255

    check(
      pixels[offset] === expected,
      `Incorrect fixture alpha at byte ${offset}`,
    )
  }

  return {
    repeats,
    quantizeMs: mappedAt - start,
    mapMs: encodedAt - mappedAt,
    encodeMs: finishedAt - encodedAt,
  }
}

async function checkCrossRealmImages() {
  const iframe = document.createElement('iframe')

  document.body.append(iframe)

  try {
    const realm = iframe.contentDocument?.defaultView

    check(realm, 'Could not open an iframe image source')
    const url = new realm.URL('/007-transparent.png', location.href)
    const blob = await (await fetch(url.href)).blob()
    const size = { width: 2, height: 2 }
    const sources = [
      [new URL(url.href), url],
      [blob, new realm.Blob([blob], { type: blob.type })],
      [
        new File([blob], 'image.png', { type: blob.type }),
        new realm.File([blob], 'image.png', { type: blob.type }),
      ],
    ] as const

    for (const [local, foreign] of sources) {
      const [reference, image] = await Promise.all([
        readGifImage(local, size),
        readGifImage(foreign, size),
      ])

      check(
        image.pixels.every((value, index) => value === reference.pixels[index]),
        'Iframe image pixels differ',
      )
    }
  } finally {
    iframe.remove()
  }
}

const output = document.querySelector('output')

check(output, 'Could not find the verification output')

try {
  const canvas = await checkCanvas()

  await checkBrowserImages()
  await checkCrossRealmImages()
  const bench = await benchmarkFixture()

  output.textContent = JSON.stringify({ canvas, bench })
  output.dataset['result'] = 'passed'
} catch (error) {
  output.textContent =
    error instanceof Error ? (error.stack ?? error.message) : String(error)
  output.dataset['result'] = 'failed'
}
