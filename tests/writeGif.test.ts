import { expect, it, vi } from 'vitest'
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

it('closes the frame source without a trailer when an asynchronous sink rejects mid-frame', async () => {
  const chunks: GifBytes[] = []
  const failure = new Error('sink failed after the image header')
  let pulled = 0
  let closed = false

  async function* frames() {
    try {
      for (const pixels of [red, green]) {
        pulled++
        yield { pixels: Uint8Array.from(pixels) }
      }
    } finally {
      closed = true
    }
  }

  await expect(
    writeGif(frames(), { width: 1, height: 1 }, async chunk => {
      chunks.push(chunk)

      if (chunks.length === 3) {
        throw failure
      }
    }),
  ).rejects.toBe(failure)
  expect(chunks).toHaveLength(3)
  expect(chunks).not.toContainEqual(Uint8Array.of(0x3b))
  expect(pulled).toBe(1)
  expect(closed).toBe(true)
})

it('rejects an empty frame source without calling the sink', async () => {
  const writeChunk = vi.fn<() => void>()

  await expect(
    writeGif([], { width: 1, height: 1 }, writeChunk),
  ).rejects.toThrow(/at least one frame/)
  expect(writeChunk).not.toHaveBeenCalled()
})
