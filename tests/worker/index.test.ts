import { setImmediate } from 'node:timers/promises'
import { expect, it, vi } from 'vitest'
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
