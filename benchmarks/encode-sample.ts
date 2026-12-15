/* oxlint-disable eslint/no-await-in-loop -- Keep one frame in flight on the single-worker path. */

import assert from 'node:assert/strict'
import { closeSync, openSync, readSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Worker, parentPort, workerData } from 'node:worker_threads'
import type { MessagePort } from 'node:worker_threads'

export type Library =
  | 'gifkit'
  | 'gifkit-delta'
  | 'gifkit-hybrid'
  | 'gifkit-shared'
  | 'gifenc'
  | 'modern-gif'

export interface EncodeSample {
  library: Library
  file: string
  width: number
  height: number
  workers: 0 | 1
  baselinePath: string
  sharedColors?: number
}

interface GifencModule {
  GIFEncoder(): {
    writeFrame(
      indices: Uint8Array,
      width: number,
      height: number,
      options: {
        delay: number
        palette: number[][]
        repeat: number
      },
    ): void
    finish(): void
    bytes(): Uint8Array<ArrayBuffer>
  }
  quantize(pixels: Uint8ClampedArray, colors: number): number[][]
  applyPalette(pixels: Uint8ClampedArray, palette: number[][]): Uint8Array
}

interface ModernGifModule {
  Encoder: new (options: {
    width: number
    height: number
    looped: boolean
    loopCount: number
  }) => {
    encode(frame: {
      data: Uint8ClampedArray
      width: number
      height: number
      delay: number
    }): Promise<void>
    flush(): Promise<ArrayBuffer>
  }
}

const require = createRequire(import.meta.url)
const delayMs = 80

function createBaselineEncoder({
  library,
  baselinePath,
  width,
  height,
}: EncodeSample) {
  const load = createRequire(join(baselinePath, 'package.json'))

  if (library === 'gifenc') {
    const { GIFEncoder, applyPalette, quantize }: GifencModule = load('gifenc')
    const gif = GIFEncoder()

    return {
      add(pixels: Uint8ClampedArray) {
        const palette = quantize(pixels, 256)

        gif.writeFrame(applyPalette(pixels, palette), width, height, {
          delay: delayMs,
          palette,
          repeat: 0,
        })
      },
      finish() {
        gif.finish()

        return gif.bytes()
      },
    }
  }

  const { Encoder }: ModernGifModule = load('modern-gif')
  const gif = new Encoder({ width, height, looped: true, loopCount: 0 })

  return {
    add(pixels: Uint8ClampedArray) {
      return gif.encode({ data: pixels, width, height, delay: delayMs })
    },
    finish: async () => new Uint8Array(await gif.flush()),
  }
}

function* rgbaFrames({ file, width, height }: EncodeSample) {
  const length = width * height * 4
  const count = statSync(file).size / length

  if (!Number.isInteger(count) || count <= 0) {
    throw new RangeError(
      'The RGBA file must contain one or more complete frames',
    )
  }

  const handle = openSync(file, 'r')

  try {
    for (let index = 0; index < count; index++) {
      const pixels = new Uint8ClampedArray(length)

      if (readSync(handle, pixels, 0, length, index * length) !== length) {
        throw new Error(`Short read on frame ${index}`)
      }

      yield { pixels, delayMs }
    }
  } finally {
    closeSync(handle)
  }
}

function callWorker(
  worker: Worker,
  pixels: Uint8ClampedArray<ArrayBuffer> | null,
) {
  return new Promise<Uint8Array<ArrayBuffer> | null>((resolve, reject) => {
    function cleanup() {
      worker.off('message', onMessage)
      worker.off('error', onError)
      worker.off('exit', onExit)
    }

    function onError(error: Error) {
      cleanup()
      reject(error)
    }

    function onExit(code: number) {
      onError(new Error(`Encoding worker exited with code ${code}`))
    }

    function onMessage(reply: Uint8Array<ArrayBuffer> | null) {
      cleanup()
      resolve(reply)
    }

    worker.once('message', onMessage)
    worker.once('error', onError)
    worker.once('exit', onExit)
    worker.postMessage(pixels, pixels ? [pixels.buffer] : [])
  })
}

function encodeTwoPass(config: EncodeSample) {
  const {
    encodeGifTwoPass,
  }: typeof import('../src/index') = require('@ntnyq/gifkit')
  const { library, width, height, sharedColors = 255 } = config
  const shared = library === 'gifkit-shared'

  return encodeGifTwoPass(() => rgbaFrames(config), {
    width,
    height,
    loop: 0,
    paletteStrategy: shared ? 'shared' : 'hybrid',
    ...(shared && { maxColors: sharedColors }),
  })
}

export async function encodeSample(config: EncodeSample) {
  const { library, width, height, workers } = config
  const twoPass = library === 'gifkit-hybrid' || library === 'gifkit-shared'

  if (twoPass && workers === 0) {
    return encodeTwoPass(config)
  }

  const frames = rgbaFrames(config)

  if (library === 'gifkit' || library === 'gifkit-delta') {
    const options = {
      width,
      height,
      loop: 0,
      frameOptimization: library === 'gifkit-delta' ? 'opaque-delta' : 'none',
    } satisfies import('../src/index').GifEncoderOptions

    if (workers === 0) {
      const {
        GifEncoder,
      }: typeof import('../src/index') = require('@ntnyq/gifkit')
      const gif = new GifEncoder(options)

      for (const frame of frames) {
        gif.addFrame(frame.pixels, frame)
      }

      return gif.finish()
    }

    const {
      encodeGifInWorker,
    }: typeof import('../src/worker/node') = require('@ntnyq/gifkit/worker/node')

    return encodeGifInWorker(frames, {
      ...options,
      workerCount: workers,
      inputOwnership: 'transfer',
      createWorker() {
        return new Worker(new URL(import.meta.url), { workerData: config })
      },
    })
  }

  if (workers === 0) {
    const gif = createBaselineEncoder(config)

    for (const { pixels } of frames) {
      await gif.add(pixels)
    }

    return gif.finish()
  }

  const worker = new Worker(new URL(import.meta.url), { workerData: config })

  try {
    if (!twoPass) {
      for (const { pixels } of frames) {
        await callWorker(worker, pixels)
      }
    }

    const bytes = await callWorker(worker, null)

    assert.ok(bytes, 'Encoding worker returned no GIF')

    return bytes
  } finally {
    await worker.terminate()
  }
}

function serveSample(port: MessagePort, config: EncodeSample) {
  if (config.library === 'gifkit' || config.library === 'gifkit-delta') {
    const {
      serveGifWorker,
    }: typeof import('../src/worker/node') = require('@ntnyq/gifkit/worker/node')

    serveGifWorker(port)

    return
  }

  if (
    config.library === 'gifkit-hybrid' ||
    config.library === 'gifkit-shared'
  ) {
    port.once('message', () => {
      const bytes = encodeTwoPass(config)

      port.postMessage(bytes, [bytes.buffer])
    })

    return
  }

  const gif = createBaselineEncoder(config)

  port.on('message', async (pixels: Uint8ClampedArray | null) => {
    if (pixels) {
      await gif.add(pixels)
      port.postMessage(null)
    } else {
      const bytes = await gif.finish()

      port.postMessage(bytes, [bytes.buffer])
    }
  })
}

if (import.meta.main) {
  if (parentPort) {
    serveSample(parentPort, workerData)
  } else {
    const [, , output, sample] = process.argv

    assert.ok(output && sample)

    const config: EncodeSample = JSON.parse(sample)
    const bytes = await encodeSample(config)
    const peakMiB = process.resourceUsage().maxRSS / 1024

    writeFileSync(output, bytes)
    console.log(peakMiB)
  }
}
