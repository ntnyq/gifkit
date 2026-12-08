# @ntnyq/gifkit/palette

Use packed GIF color tables for encoding. Standalone RGB and RGBA palettes use tuples and can also preserve several alpha levels in color-processing workflows.

## GIF palette functions

```ts
function quantizeGifPalette(
  source: GifRgbaPixels | Iterable<GifRgbaPixels>,
  options?: GifColorOptions,
): GifPalette

function mapGifPalette(
  pixels: GifRgbaPixels,
  palette: GifPalette,
  options: GifSize & Omit<GifColorOptions, 'maxColors'>,
): GifBytes
```

`quantizeGifPalette()` builds an owned palette from one tightly packed RGBA buffer or a synchronous iterable of buffers. It reserves an entry if the source needs transparency. You can reuse each input buffer once the iterable advances.

`mapGifPalette()` takes exactly `width * height * 4` bytes and returns one owned index per pixel in row order. Reserve a `transparentIndex` in the supplied table if any pixel maps to transparency. Use the same alpha threshold and background settings when quantizing and mapping.

### Reuse a global palette

```ts
import { encodeGif } from '@ntnyq/gifkit'
import { quantizeGifPalette } from '@ntnyq/gifkit/palette'

const frames = [
  { pixels: Uint8Array.of(255, 0, 0, 255, 0, 0, 0, 0), delayMs: 150 },
  { pixels: Uint8Array.of(0, 0, 0, 0, 0, 0, 255, 255), delayMs: 150 },
]

const globalPalette = quantizeGifPalette(
  frames.map(frame => frame.pixels),
  { maxColors: 16 },
)
const gif = encodeGif(frames, { width: 2, height: 1, loop: 0, globalPalette })
```

### Map pixels for indexed encoding

```ts
import { GifEncoder } from '@ntnyq/gifkit'
import { mapGifPalette } from '@ntnyq/gifkit/palette'

const pixels = Uint8Array.of(250, 0, 0, 255, 0, 0, 240, 255)
const palette = { colors: Uint8Array.of(0, 0, 255, 255, 0, 0) }
const size = { width: 2, height: 1 }

const indices = mapGifPalette(pixels, palette, size) // [1, 0]
const encoder = new GifEncoder({ ...size, globalPalette: palette })
encoder.addIndexedFrame({ indices, delayMs: 120 })
const gif = encoder.finish()
```

### GIF palette types

| Type                                   | Shape                                                                                                                                                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GifPalette`                           | `colors: Uint8Array` contains 1–256 tightly packed RGB triplets. Optional `transparentIndex: number` reserves one zero-based entry. The GIF encoder pads the table to a power of two when writing it. |
| `GifDither`                            | `'none' \| 'floyd-steinberg' \| 'atkinson' \| 'stucki'`.                                                                                                                                              |
| `GifRgbaPixels`, `GifSize`, `GifBytes` | Shared [RGBA, dimension, and byte types](./encode.md#frame-and-byte-types).                                                                                                                           |

### `GifColorOptions`

| Property             | Behavior                                                                                                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxColors`          | Integer from 2 to 256, including the reserved transparent entry. Defaults to 256. Applies when building a palette.                                                                                                                      |
| `alphaThreshold`     | Integer from 0 to 255. Pixels below the cutoff become transparent after any alpha dithering. Defaults to 128. Zero disables transparency.                                                                                               |
| `colorDither`        | `GifDither` for RGB error diffusion while mapping. Defaults to `'none'`.                                                                                                                                                                |
| `alphaDither`        | `GifDither` for partial alpha before the cutoff. Defaults to `'none'`.                                                                                                                                                                  |
| `tint`, `matte`      | Optional `RgbColor` backgrounds for blending straight-alpha pixels that survive the cutoff. `tint` takes precedence over `matte`.                                                                                                       |
| `premultipliedAlpha` | Set to `true` to use RGB channels that already include alpha as supplied, while still applying the cutoff. Explicit `false` blends against white if no `tint` or `matte` is set. Omitting all three options preserves the supplied RGB. |

## Standalone color functions

```ts
function quantize(
  pixels: GifRgbaPixels,
  maxColors: number,
  options?: QuantizeOptions,
): PaletteColor[]

function applyPalette(
  pixels: GifRgbaPixels,
  palette: readonly PaletteColor[],
  format?: PaletteFormat,
): GifBytes
```

`quantize()` accepts a maximum of 1–256 entries. `applyPalette()` maps RGBA bytes to a nonempty palette of up to 256 entries and returns one index per pixel. Both default to `'rgb565'`. The RGB formats use RGB channels for matching. `'rgba4444'` includes alpha and requires four-channel entries for mapping. For GIF output, use a packed `GifPalette` with at most one transparent index.

```ts
import { applyPalette, prequantize, quantize } from '@ntnyq/gifkit/palette'

const pixels = Uint8Array.of(240, 0, 0, 255, 240, 0, 0, 96)
const format = 'rgba4444'

prequantize(pixels, { roundRGB: 8, roundAlpha: 1 })
const colors = quantize(pixels, 2, { format })
const indices = applyPalette(pixels, colors, format)
const reconstructed = Array.from(indices, index => colors[index])
```

### Lookup and preprocessing

| Function                                                                                                  | Behavior                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nearestColor(palette, pixel, distance?)`                                                                 | Returns the closest color with the palette's tuple type, or `undefined` for an empty palette.                                                                          |
| `nearestColorIndex(palette, pixel, distance?)`                                                            | Returns the closest entry's index, or `-1` for an empty palette.                                                                                                       |
| `nearestColorIndexWithDistance(palette, pixel, distance?)`                                                | Returns `[index: number, distance: number]`, or `[-1, Infinity]` for an empty palette.                                                                                 |
| `snapColorsToPalette(palette: PaletteColor[], colors: readonly PaletteColor[], threshold?: number): void` | Replaces nearby palette entries in place using Euclidean RGB distance. Defaults to a maximum distance of 5. The replacement keeps the entry's RGB or RGBA tuple shape. |
| `prequantize(pixels: GifRgbaPixels, options?: PrequantizeOptions): void`                                  | Rounds RGB and alpha channels in place and optionally thresholds alpha after rounding.                                                                                 |

The lookup helpers accept a read-only palette and a `PaletteColor` to compare. They default to squared Euclidean distance with missing alpha treated as 255 and select the first entry on ties. An optional custom distance has type `(pixel: PaletteColor, color: PaletteColor) => number`. Entries with smaller distances take precedence.

```ts
import {
  nearestColor,
  nearestColorIndex,
  nearestColorIndexWithDistance,
  snapColorsToPalette,
} from '@ntnyq/gifkit/palette'
import type { RgbColor } from '@ntnyq/gifkit/palette'

const palette: RgbColor[] = [
  [0, 0, 0],
  [255, 0, 0],
]
const pixel: RgbColor = [248, 0, 0]

console.log(nearestColor(palette, pixel)) // [255, 0, 0]
console.log(nearestColorIndex(palette, pixel)) // 1
console.log(nearestColorIndexWithDistance(palette, pixel)) // [1, 49]

snapColorsToPalette(palette, [[250, 0, 0]])
console.log(palette[1]) // [250, 0, 0]
```

### Standalone types

| Type                 | Shape or options                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RgbColor`           | Readonly `[red, green, blue]` tuple of byte values.                                                                                                              |
| `RgbaColor`          | Readonly `[red, green, blue, alpha]` tuple of byte values.                                                                                                       |
| `PaletteColor`       | `RgbColor \| RgbaColor`.                                                                                                                                         |
| `PaletteFormat`      | `'rgb565' \| 'rgb444' \| 'rgba4444'`. The digits describe channel precision for quantization bins.                                                               |
| `QuantizeOptions`    | Optional `format`, `oneBitAlpha`, `clearAlpha`, `clearAlphaThreshold`, and `clearAlphaColor`. Alpha options apply to `'rgba4444'`.                               |
| `PrequantizeOptions` | Optional `roundRGB` (default 5) and `roundAlpha` (default 10) byte steps, plus `oneBitAlpha`. Steps of zero or one preserve the channel before the alpha cutoff. |

For both options types, `oneBitAlpha` defaults to `false`. Use `true` for a cutoff of 127 or supply a byte cutoff directly. Values at or below the cutoff become 0 and values above it become 255. In `QuantizeOptions`, `clearAlpha` defaults to `true`. It sets palette entries at or below `clearAlphaThreshold` to alpha zero and fills their RGB channels with `clearAlphaColor`. Both values default to zero.

[API index](./README.md)
