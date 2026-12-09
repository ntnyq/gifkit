# @ntnyq/gifkit/decode

Read GIF metadata, decode a single image, or iterate through a range of frames. All functions accept `GifByteSource`, which is `ArrayBufferLike | ArrayBufferView`. A view selects only its own byte range, including when it starts at a nonzero offset.

## `readGifInfo()`

```ts
function readGifInfo(source: GifByteSource, limits?: GifDecodeLimits): GifInfo
```

Reads the logical screen, global color table, loop count, image metadata, and extension sub-blocks without decompressing image data.

```ts
import { readFile } from 'node:fs/promises'
import { readGifInfo } from '@ntnyq/gifkit/decode'

const bytes = await readFile('animation.gif')
const { width, height, loop, frames, extensions } = readGifInfo(bytes, {
  maxCanvasPixels: 1920 * 1080,
  maxFrames: 500,
  maxExtensionBytes: 64 * 1024,
  maxExtensionBlocks: 4096,
})
console.log({
  width,
  height,
  loop,
  durationMs: frames.reduce((sum, frame) => sum + frame.delayMs, 0),
})
console.log(
  extensions.map(({ label, beforeFrame }) => ({ label, beforeFrame })),
)
```

## `decodeGifFrame()`

```ts
function decodeGifFrame(
  source: GifByteSource,
  index: number,
  options?: GifDecodeOptions,
): GifDecodedFrame
```

Decodes one zero-based frame. An invalid or missing index throws `RangeError`. The default output is a full composited canvas. Set `mode: 'patch'` for the original image rectangle.

```ts
import { decodeGifFrame } from '@ntnyq/gifkit/decode'

const response = await fetch('/animation.gif')
const bytes = await response.arrayBuffer()
const first = decodeGifFrame(bytes, 0)

const canvas = document.createElement('canvas')
canvas.width = first.width
canvas.height = first.height
const context = canvas.getContext('2d')
context?.putImageData(
  new ImageData(first.pixels, first.width, first.height),
  0,
  0,
)
document.body.append(canvas)
```

## `decodeGifFrames()`

```ts
function decodeGifFrames(
  source: GifByteSource,
  options?: GifDecodeFramesOptions,
): Generator<GifDecodedFrame, void>
```

Lazily yields owned RGBA frames. Keep the source bytes readable and unchanged while the iterator is active. A composited range decodes any prerequisite images to reconstruct the canvas. A patch range can skip decompressing earlier images, but still parses their blocks to find the requested range. Iteration stops at the exclusive bound or the end of the file, whichever comes first.

```ts
import { readFile } from 'node:fs/promises'
import { decodeGifFrames } from '@ntnyq/gifkit/decode'

const bytes = await readFile('animation.gif')
for (const patch of decodeGifFrames(bytes, {
  mode: 'patch',
  startFrame: 2,
  endFrameExclusive: 5,
  limits: { maxCanvasPixels: 1920 * 1080, maxDecodedPixels: 10_000_000 },
})) {
  const { index, delayMs, rect, pixels } = patch
  console.log(index, delayMs, rect.left, rect.top, pixels.length)
}
```

## Types and options

| Type                                                                     | Fields and meaning                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GifDecodeOptions`                                                       | Optional `mode: 'composited' \| 'patch'` and `limits: GifDecodeLimits`. Defaults to `'composited'`.                                                                                                                                                       |
| `GifDecodeFramesOptions`                                                 | `GifDecodeOptions` plus optional zero-based integer bounds `startFrame` (default `0`) and `endFrameExclusive` (default end of file). The end must be at least the start.                                                                                  |
| `GifDecodeLimits`                                                        | Optional `maxCanvasPixels`, `maxFrames`, `maxDecodedPixels`, `maxExtensionBytes`, and `maxExtensionBlocks`. Each defaults to unlimited.                                                                                                                   |
| `GifInfo`                                                                | Logical `width`, `height`, GIF `version` (`'87a'` or `'89a'`), `loop`, optional `globalPalette` and `backgroundIndex`, plus `frames: GifFrameInfo[]` and `extensions: GifExtension[]` in file order.                                                      |
| `GifFrameInfo`                                                           | Zero-based `index`, image `rect`, `delayMs`, `disposal`, optional `transparentIndex`, and `interlaced`. Missing graphic control data defaults to zero delay and `'unspecified'` disposal.                                                                 |
| `GifDecodedFrame`                                                        | `GifFrameInfo` plus `width`, `height`, and owned `pixels: Uint8ClampedArray<ArrayBuffer>` in row order. Dimensions describe the output canvas or patch. `rect` always describes the original image's placement. Transparent patch pixels have alpha zero. |
| `GifExtension`                                                           | `label: number` is the extension label byte, `beforeFrame: number` counts preceding image blocks, and `blocks: GifBytes[]` holds the payloads in original sub-block order.                                                                                |
| `GifBytes`, `GifDisposal`, `GifLoop`, `GifRect`, `GifSize`, `GifPalette` | Shared [GIF types](./encode.md#frame-and-byte-types) re-exported by the decoder.                                                                                                                                                                          |

`maxCanvasPixels` checks the logical screen area. `maxFrames` counts image blocks visited, including earlier ones encountered when seeking a range. `maxDecodedPixels` counts the greater of the image rectangle area and the output area for each decompressed frame, including prerequisites for compositing.

`readGifInfo()` checks the canvas, frame, and extension limits. `maxExtensionBytes` counts the total payload bytes. `maxExtensionBlocks` counts each extension and each payload block, including the graphic control payload. An empty extension counts once. The frame decoders skip retaining extensions.

[API index](./README.md) · [Decode in a worker](./worker.md#decodegifframesinworker)
