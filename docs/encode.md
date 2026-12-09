# @ntnyq/gifkit

Import from `@ntnyq/gifkit` to encode full-canvas RGBA frames or frames that already contain palette indices.

## `GifEncoder`

Use `GifEncoder` when frames arrive one at a time and you want the finished GIF in memory.

```ts
import { GifEncoder } from '@ntnyq/gifkit'

const encoder = new GifEncoder({ width: 1, height: 1, loop: 0 })
const pixels = Uint8Array.of(255, 0, 0, 255)

encoder.addFrame(pixels, { delayMs: 200 })
pixels.set([0, 0, 255, 255])
encoder.addFrame(pixels, { delayMs: 400 })

const animation = encoder.finish()

encoder.reset()
encoder.addFrame(pixels)
const stillImage = encoder.finish()
```

| Method                                                             | Behavior                                                                                                                                            |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new GifEncoder(options: GifEncoderOptions)`                       | Snapshots the settings and starts an empty GIF.                                                                                                     |
| `addFrame(pixels: GifRgbaPixels, options?: GifFrameOptions): void` | Encodes a full-canvas RGBA frame synchronously. You can reuse the input buffer as soon as the method returns.                                       |
| `addIndexedFrame(frame: GifIndexedFrame): void`                    | Encodes row-ordered palette indices with an optional image rectangle on the canvas.                                                                 |
| `finish(): GifBytes`                                               | Returns the complete GIF as owned bytes and closes the encoder. An empty GIF throws `RangeError`. Repeated calls return the same array until reset. |
| `reset(): void`                                                    | Starts an empty GIF with the same settings and reusable work buffers. It can be called before or after `finish()`.                                  |

### Indexed frames

A frame can supply its own color table or use the encoder's global table. Supply one byte per pixel in `rect` in ordinary row order, even when `interlaced` is enabled.

```ts
import { GifEncoder } from '@ntnyq/gifkit'

const encoder = new GifEncoder({ width: 3, height: 2 })
encoder.addIndexedFrame({
  indices: Uint8Array.of(0, 1),
  rect: { left: 1, top: 1, width: 2, height: 1 },
  palette: {
    colors: Uint8Array.of(255, 0, 0, 0, 0, 0),
    transparentIndex: 1,
  },
  delayMs: 120,
  disposal: 'keep',
})
const gif = encoder.finish()
```

## `encodeGif()` and `writeGif()`

```ts
function encodeGif(
  frames: Iterable<GifFrame>,
  options: GifEncoderOptions,
): GifBytes

function writeGif(
  frames: GifFrameSource,
  options: GifEncoderOptions,
  writeChunk: GifChunkWriter,
): Promise<void>
```

Both functions accept RGBA and indexed frames in playback order and require at least one frame. Use `encodeGif()` to turn a synchronous iterable into a complete GIF. Use `writeGif()` when frames come from an async source or the destination can consume chunks. It awaits each sink call before continuing. The sink can retain or transfer each owned chunk. The caller closes the destination.

```ts
import { open, readFile } from 'node:fs/promises'
import { writeGif } from '@ntnyq/gifkit'

// Each input file is one raw 480 × 270 RGBA frame.
async function* loadFrames(paths: Iterable<string>) {
  for (const path of paths) {
    yield { pixels: await readFile(path), delayMs: 100 }
  }
}

const file = await open('animation.gif', 'w')
try {
  await writeGif(
    loadFrames(['first.rgba', 'second.rgba']),
    { width: 480, height: 270, loop: 0 },
    chunk => file.writeFile(chunk),
  )
} finally {
  await file.close()
}
```

## `encodeGifTwoPass()`

Use `encodeGifTwoPass()` for opaque animations when the source can be read twice. Pass a synchronous frame factory that returns the same frames, in playback order, on each call. The factory can yield from a file or reuse one RGBA buffer as it advances. Frames must cover the full canvas, have alpha 255, and use `'keep'` or `'unspecified'` disposal. Disposal defaults to `'keep'`.

```ts
import { encodeGifTwoPass } from '@ntnyq/gifkit'

const frames = [
  { pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 },
  { pixels: Uint8Array.of(0, 0, 255, 255), delayMs: 100 },
]
const gif = encodeGifTwoPass(() => frames, {
  width: 1,
  height: 1,
  loop: 0,
})
```

`GifTwoPassEncoderOptions` accepts canvas dimensions, `loop`, [color options](./palette.md#gifcoloroptions), and a `paletteStrategy`.

| Strategy             | Behavior                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'hybrid'` (default) | Analyzes the colors used in delta rectangles. Compatible patches use a global table when it saves space, and other patches use local tables. Decoded pixels match `'opaque-delta'` with the same color settings.                            |
| `'shared'`           | Quantizes one palette from the whole animation and uses it for all frames. This can make delta encoding more effective on footage with many colors, with a possible reduction in color fidelity. Use `maxColors` to set the palette budget. |

Both strategies retain the encoded GIF in memory. Hybrid analysis also retains the palette entries used by each patch. See the [two-pass benchmark results](../benchmarks/README.md#recorded-results) for size, speed, and quality comparisons.

## Assemble GIF blocks

Use these functions to assemble a GIF or insert your own extension blocks.

| Function                                                                                       | Output                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `writeGifHeader(options: GifEncoderOptions): GifBytes`                                         | GIF89a header, logical screen descriptor, optional global table, and optional loop extension.                                 |
| `encodeGifFrameChunks(frame: GifFrame, options: GifEncoderOptions): Generator<GifBytes, void>` | Graphics control and image blocks with LZW data. The generator encodes a standalone frame and rounds its delay independently. |
| `writeGifTrailer(): GifBytes`                                                                  | Single trailer byte `0x3b`.                                                                                                   |

Use the same canvas dimensions and global palette for the header and all image blocks. For stateful delta encoding across frames, use `GifEncoder`, `encodeGif()`, or `writeGif()`.

```ts
import {
  encodeGifFrameChunks,
  writeGifHeader,
  writeGifTrailer,
} from '@ntnyq/gifkit'

const options = { width: 1, height: 1 }
const frame = {
  pixels: Uint8Array.of(255, 0, 0, 255),
  delayMs: 100,
}
const comment = Uint8Array.of(0x21, 0xfe, 2, 0x68, 0x69, 0) // "hi"
const gif = new Blob(
  [
    writeGifHeader(options),
    comment,
    ...encodeGifFrameChunks(frame, options),
    writeGifTrailer(),
  ],
  { type: 'image/gif' },
)
```

## Types and options

### `GifEncoderOptions`

`GifEncoderOptions` extends `GifSize` and [`GifColorOptions`](./palette.md#gifcoloroptions).

| Property            | Type and behavior                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `width`, `height`   | Required integer canvas dimensions from 1 to 65535 pixels.                                                                                        |
| `loop`              | `GifLoop`. Defaults to `'once'`. Use `0` for infinite looping or `1`–`65535` for that many additional plays.                                      |
| `globalPalette`     | Optional `GifPalette` for RGBA mapping and as a fallback for indexed frames. Reserve a transparent entry if any RGBA input maps to transparency.  |
| `backgroundIndex`   | Optional index into `globalPalette`. Defaults to the palette's transparent index when present, then to `0`. Setting it requires a global palette. |
| `frameOptimization` | Defaults to `'none'`. See [Frame optimization](#frame-optimization).                                                                              |

### Frame optimization

| Mode                   | Behavior and requirements                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'none'`               | Encodes the full canvas for RGBA input and the supplied rectangle for indexed input.                                                                                                                                                                                                                                                                                                  |
| `'opaque-delta'`       | Requires full-canvas RGBA frames with alpha 255 and disposal `'keep'` or `'unspecified'`. Crops to changed displayed colors. When a palette index is free, the encoder can use transparency to skip unchanged pixels within the rectangle if the compressed patch stays the same size or becomes smaller. A global palette can help keep displayed colors stable from frame to frame. |
| `'transparent-bounds'` | Requires full-canvas RGBA frames with `'restore-background'` disposal. Trims transparent borders after alpha thresholding and dithering. A fully transparent frame becomes one transparent pixel with its original timing. Frames can be encoded independently in parallel [workers](./worker.md).                                                                                    |

### Frame and byte types

| Type                                         | Shape and behavior                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GifFrameOptions`                            | Optional `delayMs` and `disposal`. Delay defaults to zero and accepts 0–655350 ms. Sequence encoders round cumulative timing to GIF's 10 ms units.                                                                                                                                                                                                                  |
| `GifRgbaFrame`                               | `GifFrameOptions` plus `pixels: GifRgbaPixels`, with exactly `width * height * 4` bytes in row order.                                                                                                                                                                                                                                                               |
| `GifIndexedFrame`                            | `GifFrameOptions` plus `indices: Uint8Array` and optional `rect: GifRect`, `palette: GifPalette`, `transparentIndex: number`, and `interlaced: boolean`. Defaults to the full canvas, the global palette when no local palette is supplied, the chosen palette's transparent index, and non-interlaced output. Indices must refer to entries in the selected table. |
| `GifFrame`                                   | `GifRgbaFrame \| GifIndexedFrame`.                                                                                                                                                                                                                                                                                                                                  |
| `GifFrameSource`                             | `Iterable<GifFrame> \| AsyncIterable<GifFrame>`.                                                                                                                                                                                                                                                                                                                    |
| `GifRgbaPixels`                              | `Uint8Array \| Uint8ClampedArray` containing tightly packed 8-bit RGBA pixels.                                                                                                                                                                                                                                                                                      |
| `GifBytes`                                   | Owned `Uint8Array<ArrayBuffer>`.                                                                                                                                                                                                                                                                                                                                    |
| `GifChunkWriter`                             | `(chunk: GifBytes) => void \| Promise<void>`.                                                                                                                                                                                                                                                                                                                       |
| `GifSize`                                    | `{ width: number, height: number }` in pixels.                                                                                                                                                                                                                                                                                                                      |
| `GifRect`                                    | `GifSize` plus numeric `left` and `top` offsets from the logical canvas origin.                                                                                                                                                                                                                                                                                     |
| `GifLoop`                                    | `'once' \| number`, with the numeric meanings described in [encoder options](#gifencoderoptions).                                                                                                                                                                                                                                                                   |
| `GifDisposal`                                | `'unspecified'`, `'keep'`, `'restore-background'`, or `'restore-previous'`.                                                                                                                                                                                                                                                                                         |
| `GifPalette`, `GifColorOptions`, `GifDither` | Packed color tables, transparency and quantization settings, and dithering modes. See [Palette types](./palette.md#gif-palette-types).                                                                                                                                                                                                                              |

Transparent pixels leave the underlying canvas in place when drawn. Disposal determines what happens after display. `'keep'` leaves the result on the canvas, `'restore-background'` clears the frame region to the background, and `'restore-previous'` restores what was there before the frame. Regular RGBA frames default to `'restore-background'`. Indexed frames and opaque-delta frames default to `'keep'`.

[API index](./README.md)
