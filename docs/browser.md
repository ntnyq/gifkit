# @ntnyq/gifkit/browser

Read pixels through a 2D canvas or encode an image sequence directly from browser sources.

## `readGifImage()`

```ts
function readGifImage(
  source: CanvasImageSource | Blob | URL | string,
  resize?: GifSize,
): Promise<GifImagePixels>
```

Pass a drawable source such as a canvas, a decoded image, or a video with a frame ready to draw. Pass a `Blob`, `URL`, or URL string to load an encoded image. Cross-origin image sources need permission for canvas pixel access. Omit `resize` to keep the intrinsic dimensions, or supply both dimensions to draw the source at the requested size.

```ts
import { readGifImage } from '@ntnyq/gifkit/browser'

const canvas = new OffscreenCanvas(2, 2)
const context = canvas.getContext('2d')!
context.fillStyle = 'red'
context.fillRect(0, 0, 2, 2)

const { pixels, width, height } = await readGifImage(canvas, {
  width: 1,
  height: 1,
})
console.log(width, height, [...pixels]) // 1 1 [255, 0, 0, 255]
```

To use video from an MP4 or another media source, pass the ready video element at the desired playback position. Each call captures the frame available at that position.

## `encodeGifImages()`

```ts
function encodeGifImages(
  frames: Iterable<GifImageFrame> | AsyncIterable<GifImageFrame>,
  options: GifEncoderOptions,
): Promise<GifBytes>
```

Processes frames in order and returns owned bytes for the complete GIF. Image sources are resized to the encoder's canvas size. A buffer or view is interpreted as already decoded RGBA data and must contain exactly `width * height * 4` bytes. A view may select a subrange of its backing buffer.

```ts
import { encodeGifImages } from '@ntnyq/gifkit/browser'

const gif = await encodeGifImages(
  [
    { data: '/first.png', delayMs: 100 },
    { data: new URL('/second.png', location.origin), delayMs: 200 },
  ],
  { width: 480, height: 270, loop: 0, frameOptimization: 'transparent-bounds' },
)
const preview = document.createElement('img')
const url = URL.createObjectURL(new Blob([gif], { type: 'image/gif' }))
preview.onload = preview.onerror = () => URL.revokeObjectURL(url)
preview.src = url
document.body.append(preview)
```

An async iterable can yield the current image or raw pixels as each frame becomes available. The adapter consumes the current frame before requesting the next one.

## Types

| Type             | Shape                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GifImagePixels` | `GifSize` plus owned `pixels: Uint8ClampedArray<ArrayBuffer>` in RGBA row order.                                                                                       |
| `GifImageFrame`  | `data: CanvasImageSource \| Blob \| URL \| string \| GifByteSource` plus optional `delayMs` and `disposal` from [`GifFrameOptions`](./encode.md#frame-and-byte-types). |
| `GifSize`        | `{ width: number, height: number }` in pixels.                                                                                                                         |

Import [`GifByteSource`](./decode.md) from `@ntnyq/gifkit/decode` and [`GifEncoderOptions` and `GifBytes`](./encode.md#types-and-options) from `@ntnyq/gifkit`.

[API index](./README.md)
