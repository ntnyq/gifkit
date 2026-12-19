import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { markAsUntransferable, Worker } from 'node:worker_threads'
import { build } from 'tsdown'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { decodeGifFrames, readGifInfo } from '../../src/decode'
import type { GifBytes, GifFrame, GifFrameSource } from '../../src/index'
import { encodeGif, writeGif } from '../../src/index'
import { joinBytes } from '../../src/utils/byteView'
import {
  decodeGifFramesInWorker,
  encodeGifInWorker,
  writeGifInWorker,
} from '../../src/worker/node'

let directory: string
let workerUrl: URL

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'gifkit-worker-'))
  const entry = fileURLToPath(
    new URL('../../src/worker/node.ts', import.meta.url),
  )

  await build({
    config: false,
    dts: false,
    entry: { adapter: entry },
    logLevel: 'silent',
    outDir: directory,
    outExtensions() {
      return {
        js: '.mjs',
      }
    },
    platform: 'node',
  })
  const adapter = pathToFileURL(join(directory, 'adapter.mjs')).href
  const source = `import { parentPort } from 'node:worker_threads'
import { serveGifWorker } from ${JSON.stringify(adapter)}
serveGifWorker(parentPort)`

  workerUrl = new URL(`data:text/javascript,${encodeURIComponent(source)}`)
})

afterAll(async () => {
  if (directory) {
    await rm(directory, { recursive: true, force: true })
  }
})

function trackWorkers() {
  const exits: Promise<number>[] = []

  return {
    exits,
    createWorker() {
      const worker = new Worker(workerUrl)

      exits.push(new Promise(resolve => worker.once('exit', resolve)))

      return worker
    },
  }
}

it('matches synchronous transparent cropping and tint through streaming and parallel workers', async () => {
  const { createWorker, exits } = trackWorkers()
  const clear = [0, 0, 0, 0]
  const partial = [240, 20, 0, 128]
  const frames = [
    Uint8Array.of(...clear, ...partial),
    Uint8Array.of(...partial, ...clear),
    new Uint8Array(8),
  ].map(pixels => ({
    pixels,
    delayMs: 1000 / 30,
  }))
  const options = {
    width: 2,
    height: 1,
    frameOptimization: 'transparent-bounds',
    tint: [0, 40, 200],
  } as const
  const expected = encodeGif(frames, options)
  const localChunks: GifBytes[] = []

  await writeGif(frames, options, chunk => {
    localChunks.push(chunk)
  })
  expect(joinBytes(localChunks)).toEqual(expected)
  const workerChunks: GifBytes[] = []

  await writeGifInWorker(
    frames,
    { ...options, workerCount: 2, createWorker },
    chunk => {
      workerChunks.push(chunk)
    },
  )
  expect(joinBytes(workerChunks)).toEqual(expected)
  expect(exits).toHaveLength(2)
  expect(
    [...decodeGifFrames(expected)].map(frame => Array.from(frame.pixels)),
  ).toEqual([
    [...clear, 120, 30, 100, 255],
    [120, 30, 100, 255, ...clear],
    [...clear, ...clear],
  ])
  await Promise.all(exits)
})

it('writes parallel frames in order and retains the caller buffers by default', async () => {
  const { createWorker, exits } = trackWorkers()
  const frames = [20, 40, 60, 80].map(color => ({
    pixels: Uint8Array.of(color, 0, 0, 255),
    delayMs: 33.3,
  }))
  const progress: number[][] = []
  const bytes = await encodeGifInWorker(frames, {
    width: 1,
    height: 1,
    workerCount: 2,
    createWorker,
    onProgress({ completedFrames, totalFrames }) {
      return progress.push([completedFrames, totalFrames!])
    },
  })

  expect(
    [...decodeGifFrames(bytes)].map(frame => [frame.delayMs, frame.pixels[0]]),
  ).toEqual([
    [30, 20],
    [40, 40],
    [30, 60],
    [30, 80],
  ])
  expect(progress).toEqual([
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ])
  expect(frames.map(frame => frame.pixels.byteLength)).toEqual([4, 4, 4, 4])
  expect(exits).toHaveLength(2)
  await Promise.all(exits)
})

it('transfers offset buffers and keeps the job on one worker for opaque delta', async () => {
  const { createWorker, exits } = trackWorkers()
  const pixels = Uint8Array.of(0, 0, 255, 0, 0, 255, 0).subarray(2, 6)
  const bytes = await encodeGifInWorker(
    [{ pixels }, { pixels: Uint8Array.of(0, 0, 255, 255) }],
    {
      width: 1,
      height: 1,
      workerCount: 4,
      frameOptimization: 'opaque-delta',
      inputOwnership: 'transfer',
      createWorker,
    },
  )

  expect(pixels.buffer.byteLength).toBe(0)
  expect(exits).toHaveLength(1)

  const padded = new Uint8Array(bytes.length + 12)

  padded.set(bytes, 4)
  const decoded = decodeGifFramesInWorker(
    new DataView(padded.buffer, 4, bytes.length),
    {
      ...trackWorkers(),
      startFrame: 1,
      inputOwnership: 'transfer',
    },
  )
  const frame = await decoded.next()

  expect(frame.value).toMatchObject({
    index: 1,
    pixels: Uint8ClampedArray.of(0, 0, 255, 255),
  })
  expect(padded.byteLength).toBe(0)
  await decoded.return()
  await Promise.all(exits)
})

it.each(['shared', 'marked as untransferable', 'WebAssembly'] as const)(
  'copies %s RGBA, indices and GIF bytes in transfer mode',
  async storage => {
    const handles = trackWorkers()

    function allocate(length: number) {
      if (storage === 'WebAssembly') {
        return new WebAssembly.Memory({ initial: 1 }).buffer
      }

      if (storage === 'shared') {
        return new SharedArrayBuffer(length)
      }

      const buffer = new ArrayBuffer(length)

      markAsUntransferable(buffer)

      return buffer
    }

    const frameBytes = new Uint8Array(allocate(7), 0, 7)
    const original = Uint8Array.of(99, 255, 0, 0, 255, 1, 99)
    const palette = { colors: Uint8Array.of(255, 0, 0, 0, 0, 255) }
    const options = { ...handles, inputOwnership: 'transfer' } as const

    frameBytes.set(original)
    const bytes = await encodeGifInWorker(
      [
        { pixels: frameBytes.subarray(1, 5) },
        { indices: frameBytes.subarray(5, 6), palette },
      ],
      { ...options, width: 1, height: 1, workerCount: 2 },
    )
    const gifBytes = new Uint8Array(
      allocate(bytes.length + 2),
      0,
      bytes.length + 2,
    )

    gifBytes.set(bytes, 1)
    const decoded: Uint8ClampedArray[] = []

    for await (const frame of decodeGifFramesInWorker(
      new DataView(gifBytes.buffer, 1, bytes.length),
      options,
    )) {
      decoded.push(frame.pixels)
    }

    expect(frameBytes).toEqual(original)
    expect(gifBytes.subarray(1, -1)).toEqual(bytes)
    expect(decoded).toEqual([
      Uint8ClampedArray.of(255, 0, 0, 255),
      Uint8ClampedArray.of(0, 0, 255, 255),
    ])
    expect(handles.exits).toHaveLength(3)
    await Promise.all(handles.exits)
  },
)

it('bounds frame intake when an asynchronous sink is slow', async () => {
  const { createWorker, exits } = trackWorkers()
  const resume = Promise.withResolvers<void>()
  const start = Promise.withResolvers<void>()
  let pulled = 0
  const chunks: Uint8Array<ArrayBuffer>[] = []

  async function* frames() {
    for (let index = 0; index < 8; index++) {
      pulled++
      yield { pixels: Uint8Array.of(index, 0, 0, 255) }
    }
  }

  const job = writeGifInWorker(
    frames(),
    { width: 1, height: 1, createWorker, workerCount: 2 },
    chunk => {
      chunks.push(chunk)
      start.resolve()

      return resume.promise
    },
  )

  await start.promise
  expect(pulled).toBe(2)
  expect(chunks).toHaveLength(1)
  resume.resolve()
  await job
  expect(pulled).toBe(8)
  expect(exits).toHaveLength(2)
  await Promise.all(exits)
})

it('cleans up on worker errors, aborts and early exit from the decode iterator', async () => {
  const handles = trackWorkers()

  await expect(
    encodeGifInWorker([{ pixels: Uint8Array.of(1, 2) }], {
      ...handles,
      width: 1,
      height: 1,
    }),
  ).rejects.toThrow(/RGBA pixel length/)

  const frame = { pixels: Uint8Array.of(0, 0, 0, 255) }
  const controller = new AbortController()
  const reason = new Error('job stopped')
  const job = encodeGifInWorker([frame, frame], {
    ...handles,
    signal: controller.signal,
    width: 1,
    height: 1,
    onProgress: () => controller.abort(reason),
  })

  await expect(job).rejects.toBe(reason)

  const bytes = await encodeGifInWorker([frame, frame], {
    ...handles,
    width: 1,
    height: 1,
  })

  expect(readGifInfo(bytes).frames).toHaveLength(2)

  for await (const decoded of decodeGifFramesInWorker(bytes, handles)) {
    expect(decoded.index).toBe(0)
    break
  }

  expect(handles.exits).toHaveLength(4)
  await Promise.all(handles.exits)
})

it('cancels a worker even when the frame source is waiting for more data', async () => {
  const waiting = Promise.withResolvers<void>()
  const received = Promise.withResolvers<IteratorResult<GifFrame>>()
  const controller = new AbortController()
  const handles = trackWorkers()
  let pulls = 0
  let closed = false
  const frames: GifFrameSource = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          if (pulls++ === 0) {
            return {
              done: false,
              value: { pixels: Uint8Array.of(0, 0, 0, 255) },
            }
          }

          waiting.resolve()

          return received.promise
        },
        async return() {
          closed = true
          received.resolve({ done: true, value: undefined })

          return {
            done: true,
            value: undefined,
          }
        },
      }
    },
  }
  const job = encodeGifInWorker(frames, {
    ...handles,
    signal: controller.signal,
    width: 1,
    height: 1,
  })

  await waiting.promise
  controller.abort()
  await expect(job).rejects.toMatchObject({ name: 'AbortError' })
  expect(closed).toBe(true)
  await Promise.all(handles.exits)
})

it('rejects on a parallel worker error while the frame source is waiting', async () => {
  const waiting = Promise.withResolvers<void>()
  const received = Promise.withResolvers<IteratorResult<GifFrame>>()
  const failed = Promise.withResolvers<Error>()
  const exited = Promise.withResolvers<number>()
  let pulls = 0
  let closed = false
  const frames: GifFrameSource = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          if (pulls++ === 0) {
            return {
              done: false,
              value: { pixels: Uint8Array.of(255, 0, 0, 255) },
            }
          }

          waiting.resolve()

          return received.promise
        },
        async return() {
          closed = true
          received.resolve({ done: true, value: undefined })

          return {
            done: true,
            value: undefined,
          }
        },
      }
    },
  }
  const source = `import { parentPort } from 'node:worker_threads'
parentPort.once('message', () => { throw new Error('Worker failed') })`
  const job = encodeGifInWorker(frames, {
    width: 1,
    height: 1,
    workerCount: 2,
    createWorker() {
      const worker = new Worker(
        new URL(`data:text/javascript,${encodeURIComponent(source)}`),
      )

      worker.once('error', failed.resolve)
      worker.once('exit', exited.resolve)

      return worker
    },
  }).catch((error: unknown) => error)

  try {
    await waiting.promise
    const error = await failed.promise

    expect(await Promise.race([job, setImmediate()])).toBe(error)
    expect(closed).toBe(true)
    await exited.promise
  } finally {
    received.resolve({ done: true, value: undefined })
    await job
  }
})

it('streams a large frame in owned chunks from a single worker', async () => {
  const { createWorker, exits } = trackWorkers()
  const width = 128
  const height = 256
  const colors = new Uint8Array(256 * 3)

  for (let index = 0; index < 256; index++) {
    colors[index * 3] = index
  }

  const indices = new Uint8Array(width * height)
  let seed = 1487

  for (let index = 0; index < indices.length; index++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    indices[index] = seed >>> 24
  }

  const chunks: Uint8Array<ArrayBuffer>[] = []

  await writeGifInWorker(
    [{ indices, palette: { colors } }],
    { width, height, createWorker },
    chunk => {
      chunks.push(structuredClone(chunk, { transfer: [chunk.buffer] }))
      expect(chunk.byteLength).toBe(0)
    },
  )
  expect(chunks.length).toBeGreaterThan(4)

  for (const chunk of chunks) {
    expect(chunk.byteLength).toBeLessThanOrEqual(16 * 1024)
  }

  const [frame] = decodeGifFrames(joinBytes(chunks))

  expect(frame?.pixels.filter((_, index) => index % 4 === 0)).toEqual(
    new Uint8ClampedArray(indices),
  )
  await Promise.all(exits)
})

it('keeps maximum delays after fractional frames in parallel jobs', async () => {
  const frames = [33.3, 11.7, 655350].map(delayMs => ({
    pixels: Uint8Array.of(255, 0, 0, 255),
    delayMs,
  }))
  const bytes = await encodeGifInWorker(frames, {
    ...trackWorkers(),
    width: 1,
    height: 1,
    workerCount: 2,
  })

  expect(readGifInfo(bytes).frames.map(frame => frame.delayMs)).toEqual([
    30, 20, 655350,
  ])
})

it.each(['copy', 'transfer'] as const)(
  'snapshots shared local palettes before advancing parallel input in %s mode',
  async inputOwnership => {
    const colors = new Uint8Array(new SharedArrayBuffer(32), 5, 3)

    function* frames() {
      colors.set([255, 0, 0])
      yield { indices: Uint8Array.of(0), palette: { colors } }
      colors.set([0, 0, 255])
      yield { indices: Uint8Array.of(0), palette: { colors } }
    }

    const bytes = await encodeGifInWorker(frames(), {
      ...trackWorkers(),
      width: 1,
      height: 1,
      workerCount: 2,
      inputOwnership,
    })

    expect(
      [...decodeGifFrames(bytes)].map(frame => Array.from(frame.pixels)),
    ).toEqual([
      [255, 0, 0, 255],
      [0, 0, 255, 255],
    ])
  },
)

it('sends only public frame fields and reads inherited metadata', async () => {
  class Frame {
    pixels = Uint8Array.of(255, 0, 0, 255)
    callback = () => {}

    get delayMs() {
      return 120
    }

    get disposal() {
      return 'keep' as const
    }
  }

  const bytes = await encodeGifInWorker([new Frame()], {
    ...trackWorkers(),
    width: 1,
    height: 1,
  })

  expect(readGifInfo(bytes).frames[0]).toMatchObject({
    delayMs: 120,
    disposal: 'keep',
  })
})
