import { expect, it } from 'vitest'
import { readGifInfo } from '../src/decode'
import { writeGif } from '../src/index'
import type { GifBytes } from '../src/index'
import { joinBytes } from '../src/utils/byteView'

const red = [255, 0, 0, 255]
const green = [0, 255, 0, 255]

it('honors sink backpressure and closes a frame source when writing fails', async () => {
  const chunks: GifBytes[] = []
  let received = 0
  let closed = false
  const failure = new Error('sink failed')

  async function* frames() {
    try {
      for (const pixels of [red, green]) {
        received++
        yield { pixels: Uint8Array.from(pixels) }
      }
    } finally {
      closed = true
    }
  }

  const gate = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  const result = writeGif(frames(), { width: 1, height: 1 }, chunk => {
    chunks.push(chunk)
    started.resolve()

    return gate.promise
  })

  await started.promise
  expect(received).toBe(1)
  expect(chunks).toHaveLength(1)
  gate.resolve()
  await result
  expect(closed).toBe(true)
  expect(readGifInfo(joinBytes(chunks)).frames).toHaveLength(2)

  closed = false
  await expect(
    writeGif(frames(), { width: 1, height: 1 }, () => {
      throw failure
    }),
  ).rejects.toBe(failure)
  expect(closed).toBe(true)
})
