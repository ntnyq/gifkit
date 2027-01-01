import type { GifSize } from '../types/gif'
import { gifArea } from '../utils/validation'

/**
 * Pixels read from a browser image source
 */
export interface GifImagePixels extends GifSize {
  /**
   * Owned RGBA pixels in row order
   */
  pixels: Uint8ClampedArray<ArrayBuffer>
}

function isBlob(source: CanvasImageSource | Blob | URL): source is Blob {
  if (source instanceof Blob) {
    return true
  }

  const tag = Object.prototype.toString.call(source)

  return tag === '[object Blob]' || tag === '[object File]'
}

function isUrl(source: CanvasImageSource | URL): source is URL {
  return (
    source instanceof URL ||
    Object.prototype.toString.call(source) === '[object URL]'
  )
}

/**
 * Reads the intrinsic pixel dimensions of an already loaded canvas image source
 * @param source - Image, canvas, video or another drawable source
 * @returns The source width and height in pixels
 */
function imageSize(source: CanvasImageSource): GifSize {
  if ('videoWidth' in source) {
    return {
      width: source.videoWidth,
      height: source.videoHeight,
    }
  }

  if ('naturalWidth' in source) {
    return {
      width: source.naturalWidth,
      height: source.naturalHeight,
    }
  }

  if ('displayWidth' in source) {
    return {
      width: source.displayWidth,
      height: source.displayHeight,
    }
  }

  const { width, height } = source

  if (typeof width === 'number' && typeof height === 'number') {
    return {
      width,
      height,
    }
  }

  if (typeof width === 'object' && typeof height === 'object') {
    return {
      width: width.baseVal.value,
      height: height.baseVal.value,
    }
  }

  throw new TypeError('Unsupported browser image source')
}

/**
 * Loads an encoded image using the APIs available in the browser context
 * @param source - Blob or URL to decode
 * @returns A drawable image and an optional resource cleanup callback
 */
async function loadImage(
  source: Blob | string | URL,
): Promise<{ source: CanvasImageSource; close?: () => void }> {
  const inputIsBlob = typeof source !== 'string' && isBlob(source)

  if (typeof Image === 'function' && !inputIsBlob) {
    const image = new Image()

    image.crossOrigin = 'anonymous'
    image.src = String(source)
    await image.decode()

    return {
      source: image,
    }
  }

  const blob = inputIsBlob
    ? source
    : await fetch(source).then(response => {
        if (!response.ok) {
          throw new Error(
            `Could not load GIF image source: HTTP ${response.status}`,
          )
        }

        return response.blob()
      })

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)

    return {
      source: bitmap,
      close: () => bitmap.close(),
    }
  }

  if (typeof Image !== 'function') {
    throw new Error('Image decoding requires Image or createImageBitmap')
  }

  // Use an object URL when a browser offers Image decoding without ImageBitmap.
  const url = URL.createObjectURL(blob)

  try {
    return await loadImage(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Reads and optionally resizes pixels through a browser 2D canvas
 * @param source - A ready canvas image source, Blob, URL or URL string
 * @param resize - Output dimensions in pixels. Omit to use the intrinsic dimensions.
 * @returns Owned RGBA pixels and their output dimensions
 *
 * @example
 *
 * ```typescript
 * import { readGifImage } from '@ntnyq/gifkit/browser'
 *
 * const canvas = new OffscreenCanvas(2, 2)
 * const { pixels, width, height } = await readGifImage(canvas, { width: 1, height: 1 })
 * console.log(width, height, [...pixels]) // => 1 1 [0, 0, 0, 0]
 * ```
 */
export async function readGifImage(
  source: CanvasImageSource | Blob | URL | string,
  resize?: GifSize,
): Promise<GifImagePixels> {
  const image =
    typeof source === 'string' || isBlob(source) || isUrl(source)
      ? await loadImage(source)
      : { source }

  try {
    const size = resize ?? imageSize(image.source)

    gifArea(size)
    const { width, height } = size
    const canvas =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(width, height)
        : document.createElement('canvas')

    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })

    if (!context || !('drawImage' in context)) {
      throw new Error(
        'A 2D canvas context is required to read GIF image pixels',
      )
    }

    context.drawImage(image.source, 0, 0, width, height)

    return {
      width,
      height,
      pixels: context.getImageData(0, 0, width, height).data,
    }
  } finally {
    image.close?.()
  }
}
