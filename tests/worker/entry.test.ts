import { afterEach, expect, it, vi } from 'vitest'
import { decodeGifFrame } from '../../src/decode'
import { encodeGifInWorker } from '../../src/worker/index'
import { createWebWorkerPair } from './webWorkerPair'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('serves GIF jobs on the worker scope as soon as the entry loads', async () => {
  const { scope, worker, terminate } = createWebWorkerPair()

  vi.stubGlobal('self', scope)
  await import('../../src/worker/entry')

  const pixels = Uint8Array.of(255, 0, 0, 255)
  const bytes = await encodeGifInWorker([{ pixels }], {
    width: 1,
    height: 1,
    createWorker: () => worker,
  })

  expect(decodeGifFrame(bytes, 0).pixels).toEqual(new Uint8ClampedArray(pixels))
  expect(terminate).toHaveBeenCalledTimes(1)
})
