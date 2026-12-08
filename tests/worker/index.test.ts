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
