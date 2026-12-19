import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { encodeGifImages, readGifImage } from '../src/browser'
import { decodeGifFrames } from '../src/decode'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mockCanvas(width: number, height: number) {
  const pixels = new Uint8ClampedArray(width * height * 4)

  pixels.set([12, 34, 56, 255])
  const drawImage = vi.fn<CanvasRenderingContext2D['drawImage']>()
  const getImageData = vi.fn<() => Pick<ImageData, 'data'>>(() => ({
    data: pixels,
  }))
  const context = { drawImage, getImageData }
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn<() => typeof context>(() => context),
  }

  return {
    canvas,
    drawImage,
    getImageData,
    pixels,
  }
}

function stubOffscreenCanvas(canvas: ReturnType<typeof mockCanvas>['canvas']) {
  const OffscreenCanvas = vi.fn<() => typeof canvas>(function () {
    return canvas
  })

  vi.stubGlobal('OffscreenCanvas', OffscreenCanvas)

  return OffscreenCanvas
}

it('encodes raw offset and browser image frames from an async source', async () => {
  const { canvas, drawImage, pixels } = mockCanvas(1, 1)

  stubOffscreenCanvas(canvas)
  const bitmap = { width: 2, height: 4, close: vi.fn<() => void>() }

  vi.stubGlobal('createImageBitmap', async () => bitmap)
  const blob = new Blob(['image'])

  async function* frames() {
    const raw = Uint8Array.of(99, 255, 0, 0, 255, 99)

    yield { data: new DataView(raw.buffer, 1, 4), delayMs: 20 }
    raw.fill(0)
    yield { data: blob, delayMs: 40 }
  }

  const bytes = await encodeGifImages(frames(), { width: 1, height: 1 })

  expect(
    [...decodeGifFrames(bytes)].map(frame =>
      [frame.delayMs].concat(Array.from(frame.pixels)),
    ),
  ).toEqual([
    [20, 255, 0, 0, 255],
    [40, ...pixels],
  ])
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(bitmap, 0, 0, 1, 1)
  expect(bitmap.close).toHaveBeenCalledTimes(1)
})

it('closes an async frame source and stops reading images after a decode failure', async () => {
  const failure = new Error('Could not decode image')
  const blob = new Blob(['image'])
  const raw = Uint8Array.of(255, 0, 0, 255)
  let pulled = 0
  let closed = false

  vi.stubGlobal('createImageBitmap', async () => {
    throw failure
  })

  async function* frames() {
    try {
      for (const data of [raw, blob, raw]) {
        pulled++
        yield { data }
      }
    } finally {
      closed = true
    }
  }

  await expect(encodeGifImages(frames(), { width: 1, height: 1 })).rejects.toBe(
    failure,
  )
  expect(pulled).toBe(2)
  expect(closed).toBe(true)
})

it.each(['ArrayBuffer', 'SharedArrayBuffer'])(
  'encodes raw %s pixels from another realm',
  async constructor => {
    const data = runInNewContext(`new ${constructor}(4)`) as ArrayBufferLike

    new Uint8Array(data).set([255, 0, 0, 255])
    const bytes = await encodeGifImages([{ data }], { width: 1, height: 1 })

    expect([...decodeGifFrames(bytes)][0]?.pixels).toEqual(
      Uint8ClampedArray.of(255, 0, 0, 255),
    )
  },
)

it.each([
  { resize: undefined, width: 3, height: 2 },
  { resize: { width: 2, height: 1 }, width: 2, height: 1 },
])(
  'reads video pixels at $width × $height',
  async ({ resize, width, height }) => {
    const source = {
      videoWidth: 3,
      videoHeight: 2,
      width: 1,
      height: 1,
    } as HTMLVideoElement
    const { canvas, drawImage, getImageData, pixels } = mockCanvas(
      width,
      height,
    )
    const OffscreenCanvas = stubOffscreenCanvas(canvas)

    await expect(readGifImage(source, resize)).resolves.toEqual({
      width,
      height,
      pixels,
    })
    expect(OffscreenCanvas).toHaveBeenCalledExactlyOnceWith(width, height)
    expect(canvas.getContext).toHaveBeenCalledExactlyOnceWith('2d', {
      willReadFrequently: true,
    })
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(
      source,
      0,
      0,
      width,
      height,
    )
    expect(getImageData).toHaveBeenCalledExactlyOnceWith(0, 0, width, height)
  },
)

it('decodes a URL with Image and falls back to a DOM canvas', async () => {
  const url = new URL('https://example.test/image.png')
  const { canvas, drawImage, pixels } = mockCanvas(2, 1)
  const decode = vi
    .fn<HTMLImageElement['decode']>()
    .mockResolvedValue(undefined)
  const image = {
    src: '',
    crossOrigin: '',
    naturalWidth: 2,
    naturalHeight: 1,
    decode,
  }
  const createElement = vi.fn<() => typeof canvas>(() => canvas)

  vi.stubGlobal('Image', function () {
    return image
  })
  vi.stubGlobal('OffscreenCanvas', undefined)
  vi.stubGlobal('document', { createElement })

  await expect(readGifImage(url)).resolves.toEqual({
    width: 2,
    height: 1,
    pixels,
  })
  expect(image.src).toBe(url.href)
  expect(image.crossOrigin).toBe('anonymous')
  expect(decode).toHaveBeenCalledTimes(1)
  expect(createElement).toHaveBeenCalledExactlyOnceWith('canvas')
  expect(canvas).toMatchObject({ width: 2, height: 1 })
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 2, 1)
})

it('decodes a Blob with ImageBitmap and closes it after reading', async () => {
  const blob = new Blob(['image'])
  const bitmap = { width: 1, height: 1, close: vi.fn<() => void>() }
  const createImageBitmap = vi.fn<(blob: Blob) => Promise<typeof bitmap>>()

  createImageBitmap.mockResolvedValue(bitmap)
  const { canvas, drawImage, pixels } = mockCanvas(1, 1)

  stubOffscreenCanvas(canvas)
  vi.stubGlobal('createImageBitmap', createImageBitmap)

  await expect(readGifImage(blob)).resolves.toEqual({
    width: 1,
    height: 1,
    pixels,
  })
  expect(createImageBitmap).toHaveBeenCalledExactlyOnceWith(blob)
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(bitmap, 0, 0, 1, 1)
  expect(bitmap.close).toHaveBeenCalledTimes(1)
})

it.each(['succeeds', 'fails'] as const)(
  'revokes the fallback Blob URL when Image.decode %s',
  async outcome => {
    const blob = new Blob(['image'])
    const url = 'blob:https://example.test/image'
    const failure =
      outcome === 'fails' ? new Error('Could not decode image') : undefined
    const { canvas, drawImage, pixels } = mockCanvas(1, 1)
    const image = {
      src: '',
      naturalWidth: 1,
      naturalHeight: 1,
      decode: vi.fn<HTMLImageElement['decode']>(async () => {
        if (failure) {
          throw failure
        }
      }),
    }

    stubOffscreenCanvas(canvas)
    vi.stubGlobal('createImageBitmap', undefined)
    vi.stubGlobal('Image', function () {
      return image
    })
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue(url)
    const revokeObjectURL = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {})

    const result = await readGifImage(blob).catch((error: unknown) => error)

    expect(result).toEqual(failure ?? { width: 1, height: 1, pixels })
    expect(drawImage.mock.calls).toEqual(failure ? [] : [[image, 0, 0, 1, 1]])
    expect(image.src).toBe(url)
    expect(image.decode).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob)
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(url)
  },
)

it('closes a decoded ImageBitmap when a 2D context is unavailable', async () => {
  const bitmap = { width: 1, height: 1, close: vi.fn<() => void>() }

  vi.stubGlobal('createImageBitmap', async () => bitmap)
  vi.stubGlobal('OffscreenCanvas', function () {
    return {
      getContext: () => null,
    }
  })

  await expect(readGifImage(new Blob(['image']))).rejects.toThrow(
    /2D canvas context/,
  )
  expect(bitmap.close).toHaveBeenCalledTimes(1)
})

it('reports HTTP failures when loading a URL without Image', async () => {
  const url = 'https://example.test/missing.png'
  const fetch = vi.fn<typeof globalThis.fetch>()

  fetch.mockResolvedValue(new Response(null, { status: 404 }))
  vi.stubGlobal('Image', undefined)
  vi.stubGlobal('fetch', fetch)

  await expect(readGifImage(url)).rejects.toThrow(/HTTP 404/)
  expect(fetch).toHaveBeenCalledExactlyOnceWith(url)
})

it('preserves inherited image timing and disposal', async () => {
  class ImageFrame {
    data = Uint8Array.of(255, 0, 0, 255)

    get delayMs() {
      return 120
    }

    get disposal() {
      return 'keep' as const
    }
  }

  const bytes = await encodeGifImages([new ImageFrame()], {
    width: 1,
    height: 1,
  })

  expect([...decodeGifFrames(bytes)][0]).toMatchObject({
    delayMs: 120,
    disposal: 'keep',
  })
})
