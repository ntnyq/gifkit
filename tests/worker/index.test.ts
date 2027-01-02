import { setImmediate } from 'node:timers/promises'
import { expect, it, vi } from 'vitest'
import type { WorkerRequest } from '../../src/core/worker/protocol'
import { decodeGifFrame, decodeGifFrames } from '../../src/decode'
import { encodeGif } from '../../src/index'
import type { GifBytes } from '../../src/index'
import { joinBytes } from '../../src/utils/byteView'
import {
  decodeGifFramesInWorker,
  encodeGifInWorker,
  serveGifWorker,
  writeGifInWorker,
} from '../../src/worker/index'
import type { GifWorkerProgress } from '../../src/worker/index'
import { createWebWorkerPair } from './webWorkerPair'

const size = { width: 1, height: 1 }

it('encodes frames through a Web Worker scope and reports progress', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()

  serveGifWorker(scope)
  const frames = [20, 40].map(red => ({
    pixels: Uint8Array.of(red, 0, 0, 255),
  }))
  const onProgress = vi.fn<(progress: GifWorkerProgress) => void>()

  const bytes = await encodeGifInWorker(frames, {
    ...size,
    createWorker: () => worker,
    onProgress,
  })

  expect([...decodeGifFrames(bytes)].map(frame => frame.pixels[0])).toEqual([
    20, 40,
  ])
  expect(onProgress.mock.calls).toEqual([
    [{ completedFrames: 1, totalFrames: 2 }],
    [{ completedFrames: 2, totalFrames: 2 }],
  ])
  expect(frames.map(frame => frame.pixels.byteLength)).toEqual([4, 4])
  expect(terminate).toHaveBeenCalledTimes(1)
})

it('preserves frame order and progress when onProgress shifts the input array', async () => {
  const { scope, worker } = createWebWorkerPair()

  serveGifWorker(scope)
  const frames = [20, 40, 60].map(red => ({
    pixels: Uint8Array.of(red, 0, 0, 255),
  }))
  const progress: GifWorkerProgress[] = []

  const bytes = await encodeGifInWorker(frames, {
    ...size,
    createWorker: () => worker,
    onProgress(update) {
      progress.push(update)

      if (update.completedFrames === 1) {
        frames.shift()
      }
    },
  })

  expect([...decodeGifFrames(bytes)].map(frame => frame.pixels[0])).toEqual([
    20, 40, 60,
  ])
  expect(progress).toEqual([
    { completedFrames: 1, totalFrames: 3 },
    { completedFrames: 2, totalFrames: 3 },
    { completedFrames: 3, totalFrames: 3 },
  ])
})

it('writes ordered chunks from a Web Worker', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()

  serveGifWorker(scope)
  const pixels = Uint8Array.of(0, 255, 0, 255)
  const chunks: GifBytes[] = []

  await writeGifInWorker(
    [{ pixels }],
    { ...size, createWorker: () => worker },
    chunk => {
      chunks.push(chunk)
    },
  )

  expect(chunks.length).toBeGreaterThan(1)
  expect(decodeGifFrame(joinBytes(chunks), 0).pixels).toEqual(
    new Uint8ClampedArray(pixels),
  )
  expect(terminate).toHaveBeenCalledTimes(1)
})

it.each([1, 2])(
  'writes %i ready frames while the parallel source is paused',
  async readyFrames => {
    const workers = Array.from({ length: 2 }, createWebWorkerPair)
    const handles = workers.map(({ worker }) => worker).values()
    const waiting = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const repliesReady = Promise.withResolvers<void>()
    const controller = new AbortController()
    const chunks: GifBytes[] = []
    let replies = 0

    for (const { scope, worker } of workers) {
      serveGifWorker(scope)
      worker.addEventListener('message', () => {
        if (++replies === readyFrames) {
          repliesReady.resolve()
        }
      })
    }

    async function* frames() {
      const sequence = [20, 40, 60].map(red => ({
        pixels: Uint8Array.of(red, 0, 0, 255),
        delayMs: 16,
      }))

      yield* sequence.slice(0, readyFrames)
      waiting.resolve()
      await resume.promise
      yield* sequence.slice(readyFrames)
    }

    const job = writeGifInWorker(
      frames(),
      {
        ...size,
        workerCount: 2,
        createWorker: () => handles.next().value!,
        signal: controller.signal,
        onProgress({ completedFrames }) {
          if (completedFrames === readyFrames) {
            resume.resolve()
          }
        },
      },
      chunk => {
        chunks.push(chunk)
      },
    )
    const settled = job.catch((error: unknown) => error)

    try {
      await Promise.all([waiting.promise, repliesReady.promise])
      expect(
        await Promise.race([
          resume.promise.then(() => true),
          setImmediate(false),
        ]),
      ).toBe(true)
      await job
      expect(
        [...decodeGifFrames(joinBytes(chunks))].map(frame => [
          frame.pixels[0],
          frame.delayMs,
        ]),
      ).toEqual([
        [20, 20],
        [40, 10],
        [60, 20],
      ])
    } finally {
      controller.abort()
      resume.resolve()
      await settled
    }
  },
)

it('copies only the selected RGBA, index, and GIF byte ranges by default', async () => {
  const received: number[][] = []

  function createWorker() {
    const { scope, worker } = createWebWorkerPair()

    scope.addEventListener(
      'message',
      ({ data }: MessageEvent<WorkerRequest>) => {
        const view =
          data.type === 'start-decode'
            ? data.bytes
            : data.type === 'frame'
              ? 'pixels' in data.frame
                ? data.frame.pixels
                : data.frame.indices
              : undefined

        if (view) {
          received.push([
            view.byteOffset,
            view.byteLength,
            view.buffer.byteLength,
          ])
        }
      },
    )
    serveGifWorker(scope)

    return worker
  }

  const pixels = Uint8ClampedArray.of(99, 255, 0, 0, 255, 99).subarray(1, 5)
  const indices = Uint8Array.of(99, 0).subarray(1)
  const bytes = await encodeGifInWorker(
    [{ pixels }, { indices, palette: { colors: Uint8Array.of(0, 0, 255) } }],
    { ...size, createWorker },
  )
  const padded = new Uint8Array(bytes.length + 16)

  padded.set(bytes, 5)
  const decoded = decodeGifFramesInWorker(
    new DataView(padded.buffer, 5, bytes.length),
    { createWorker },
  )
  const decodedPixels: number[][] = []

  for await (const frame of decoded) {
    decodedPixels.push([...frame.pixels])
  }

  expect(decodedPixels).toEqual([
    [255, 0, 0, 255],
    [0, 0, 255, 255],
  ])
  expect(received).toEqual([
    [0, 4, 4],
    [0, 1, 1],
    [0, bytes.length, bytes.length],
  ])
  expect([
    pixels.buffer.byteLength,
    indices.buffer.byteLength,
    padded.byteLength,
  ]).toEqual([6, 2, bytes.length + 16])
})

it('transfers decode input and terminates the Web Worker on early exit', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()

  serveGifWorker(scope)
  const pixels = Uint8Array.of(0, 0, 255, 255)
  const bytes = encodeGif([{ pixels }, { pixels }], size)
  const onProgress = vi.fn<(progress: GifWorkerProgress) => void>()
  const decoded = decodeGifFramesInWorker(bytes, {
    createWorker: () => worker,
    inputOwnership: 'transfer',
    onProgress,
  })

  const first = await decoded.next()

  await decoded.return()

  expect(first).toMatchObject({
    done: false,
    value: { index: 0, pixels: new Uint8ClampedArray(pixels) },
  })
  expect(bytes.buffer.byteLength).toBe(0)
  expect(onProgress).toHaveBeenCalledExactlyOnceWith({ completedFrames: 1 })
  expect(terminate).toHaveBeenCalledTimes(1)
})

it('rejects with the original error and terminates the Web Worker', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()
  const error = new Error('Worker failed to load')
  const event = Object.assign(new Event('error', { cancelable: true }), {
    error,
  })

  scope.addEventListener('message', () => worker.dispatchEvent(event), {
    once: true,
  })

  const job = encodeGifInWorker([{ pixels: Uint8Array.of(0, 0, 0, 255) }], {
    ...size,
    createWorker: () => worker,
  })

  await expect(job).rejects.toBe(error)
  expect(event.defaultPrevented).toBe(true)
  expect(terminate).toHaveBeenCalledTimes(1)
})

it('rejects a later frame error while an earlier Web Worker still owes a reply', async () => {
  const first = createWebWorkerPair()
  const second = createWebWorkerPair()
  const workers = [first.worker, second.worker].values()
  const replied = Promise.withResolvers<void>()
  const controller = new AbortController()

  serveGifWorker(second.scope)
  second.worker.addEventListener('message', () => replied.resolve(), {
    once: true,
  })
  const job = encodeGifInWorker(
    [{ pixels: Uint8Array.of(255, 0, 0, 255) }, { pixels: Uint8Array.of(1) }],
    {
      ...size,
      workerCount: 2,
      createWorker: () => workers.next().value!,
      signal: controller.signal,
    },
  ).catch((error: unknown) => error)

  try {
    await replied.promise

    expect(await Promise.race([job, setImmediate()])).toMatchObject({
      name: 'RangeError',
      message: 'RGBA pixel length does not match the canvas dimensions',
    })
    expect(first.terminate).toHaveBeenCalledTimes(1)
    expect(second.terminate).toHaveBeenCalledTimes(1)
  } finally {
    controller.abort()
    await job
  }
})

it('rejects a Web Worker transport error while the sink is still writing', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()
  const replied = Promise.withResolvers<void>()
  const writing = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const error = new Error('Worker failed during a write')
  const writeChunk = vi.fn<() => Promise<void>>(() => {
    writing.resolve()

    return release.promise
  })

  serveGifWorker(scope)
  worker.addEventListener('message', () => replied.resolve(), { once: true })
  const job = writeGifInWorker(
    [{ pixels: Uint8Array.of(255, 0, 0, 255) }],
    { ...size, workerCount: 2, createWorker: () => worker },
    writeChunk,
  ).catch((failure: unknown) => failure)

  try {
    await Promise.all([replied.promise, writing.promise])
    worker.dispatchEvent(
      Object.assign(new Event('error', { cancelable: true }), { error }),
    )

    expect(await Promise.race([job, setImmediate()])).toBe(error)
    expect(writeChunk).toHaveBeenCalledTimes(1)
    expect(terminate).toHaveBeenCalledTimes(1)
  } finally {
    release.resolve()
    await job
  }
})

it('rejects and terminates the Web Worker when a reply cannot be deserialized', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()

  scope.addEventListener(
    'message',
    () => worker.dispatchEvent(new MessageEvent('messageerror')),
    { once: true },
  )

  const job = encodeGifInWorker([{ pixels: Uint8Array.of(0, 0, 0, 255) }], {
    ...size,
    createWorker: () => worker,
  })

  await expect(job).rejects.toThrow(
    'Could not deserialize a GIF worker response',
  )
  expect(terminate).toHaveBeenCalledTimes(1)
})

it('copies inherited indexed frame fields and only the selected palette bytes', async () => {
  const { scope, worker } = createWebWorkerPair()
  const colors = Uint8Array.of(99, 255, 0, 0, 0, 0, 255, 99).subarray(1, 7)
  const lengths: number[] = []

  scope.addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
    if (data.type === 'frame' && 'indices' in data.frame) {
      lengths.push(data.frame.palette!.colors.buffer.byteLength)
    }
  })
  serveGifWorker(scope)

  class Frame {
    indices = Uint8Array.of(0)

    get rect() {
      return {
        left: 1,
        top: 0,
        width: 1,
        height: 1,
      }
    }

    get palette() {
      return {
        colors,
      }
    }

    get transparentIndex() {
      return 1
    }

    get interlaced() {
      return true
    }
  }

  const bytes = await encodeGifInWorker([new Frame()], {
    width: 2,
    height: 1,
    createWorker: () => worker,
  })

  expect(lengths).toEqual([6])
  expect(decodeGifFrame(bytes, 0)).toMatchObject({
    rect: { left: 1, width: 1 },
    transparentIndex: 1,
    interlaced: true,
    pixels: Uint8ClampedArray.of(0, 0, 0, 0, 255, 0, 0, 255),
  })
})

it.each([
  {
    failure: new DOMException('Posting failed', 'DataCloneError'),
    lengths: [6, 4],
  },
  { failure: new TypeError('ArrayBuffer is not detachable'), lengths: [6, 4] },
  {
    failure: new DOMException('Posting failed', 'InvalidStateError'),
    lengths: [6],
  },
])(
  'limits transfer attempts on $failure.name',
  async ({ failure, lengths: expected }) => {
    const { worker, terminate } = createWebWorkerPair()
    const pixels = Uint8Array.of(99, 255, 0, 0, 255, 99).subarray(1, 5)
    const lengths: number[] = []

    worker.postMessage = (message: WorkerRequest) => {
      if (message.type === 'frame' && 'pixels' in message.frame) {
        lengths.push(message.frame.pixels.buffer.byteLength)
      }

      throw failure
    }
    const job = encodeGifInWorker([{ pixels }], {
      ...size,
      createWorker: () => worker,
      inputOwnership: 'transfer',
    })

    await expect(job).rejects.toBe(failure)
    expect(lengths).toEqual(expected)
    expect(terminate).toHaveBeenCalledTimes(1)
  },
)
