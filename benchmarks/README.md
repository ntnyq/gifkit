# Benchmarks and compatibility

Run the benchmark commands from the repository root after installing the development dependencies. Both suites use the built package, Node.js, and `ffmpeg` on your `PATH`.

```sh
pnpm install --frozen-lockfile
pnpm build
```

## Encoding stages

Run the Vitest stage benchmarks with a single PNG and its actual dimensions. The suite measures palette quantization, palette mapping, and indexed frame encoding.

```sh
GIFKIT_BENCH_PNG=/path/to/gifenc/test/fixtures/baboon.png \
  GIFKIT_BENCH_WIDTH=512 GIFKIT_BENCH_HEIGHT=512 pnpm bench stages
```

The stage suite defaults to 100 iterations per measurement. It skips when `GIFKIT_BENCH_PNG` is unset. [Stage benchmark source](./stages.bench.ts)

## Encoding comparison

Run the Vitest comparison with a headerless file of consecutive, tightly packed 8-bit RGBA frames. Each frame occupies `width * height * 4` bytes. Every configuration uses 80 ms per frame and loops indefinitely. Vitest reports timing and throughput. A separate process per configuration measures peak RSS and produces the GIF for validation of dimensions, frame count, delays, looping, and transparency. FFmpeg decodes the source and output for RGB PSNR. The report includes total file size, color table bytes, LZW payload bytes, and the sum of encoded frame rectangle areas as a percentage of the full canvas area across all frames.

```sh
npm install --prefix /path/to/baselines gifenc@1.0.3 modern-gif@2.1.0
GIFKIT_BENCH_BASELINES=/path/to/baselines GIFKIT_BENCH_RGBA=/path/to/sample.rgba \
  GIFKIT_BENCH_WIDTH=480 GIFKIT_BENCH_HEIGHT=480 GIFKIT_BENCH_RUNS=5 pnpm bench encode
```

Set both `GIFKIT_BENCH_BASELINES` and `GIFKIT_BENCH_RGBA` to enable the comparison. The suite skips when both are unset. Set `GIFKIT_BENCH_OPAQUE_DELTA=1` with fully opaque input to include `gifkit-delta`, which uses `frameOptimization: 'opaque-delta'`. The comparison defaults to 3 iterations per configuration. In both suites, supply positive integers for `GIFKIT_BENCH_WIDTH`, `GIFKIT_BENCH_HEIGHT`, and any override of `GIFKIT_BENCH_RUNS`. [Encoding benchmark source](./encode.bench.ts)

## Recorded results

Measured on December 9, 2026 on an Apple M5 Pro with Node.js 26.13.1, FFmpeg 9.1, gifenc 1.0.3, and modern-gif 2.1.0. Each sample reused the same RGBA input as the previous comparison. All encoders ran with dithering disabled. Times are medians of five runs, including reading the input and returning the GIF in memory. Worker timings also include setup, transfers, and final assembly. The source RGBA files are external benchmark inputs.

| Sample                                   | Encoder      | Single thread | One worker |  GIF size | RGB PSNR |
| ---------------------------------------- | ------------ | ------------: | ---------: | --------: | -------: |
| X animation, 350 × 262, 14 frames        | gifkit       |       57.5 ms |   102.9 ms | 887.0 KiB | 41.05 dB |
|                                          | gifkit-delta |       58.2 ms |   105.7 ms | 692.6 KiB | 41.05 dB |
|                                          | gifenc       |       78.3 ms |   117.8 ms | 787.9 KiB | 37.76 dB |
|                                          | modern-gif   |      218.8 ms |   267.4 ms | 617.1 KiB | 40.18 dB |
| Fixed background, 350 × 262, 38 frames   | gifkit       |       34.2 ms |    72.4 ms | 151.2 KiB |        ∞ |
|                                          | gifkit-delta |       25.7 ms |    71.1 ms |  55.7 KiB |        ∞ |
|                                          | gifenc       |       41.9 ms |    75.7 ms | 130.8 KiB | 67.84 dB |
|                                          | modern-gif   |      162.5 ms |   203.8 ms |  31.8 KiB | 82.97 dB |
| Full-frame motion, 480 × 480, 240 frames | gifkit       |    1,099.6 ms | 1,295.0 ms |  4.20 MiB | 48.86 dB |
|                                          | gifkit-delta |    1,290.6 ms | 1,509.2 ms |  3.46 MiB | 48.86 dB |
|                                          | gifenc       |    2,350.4 ms | 2,553.8 ms |  4.09 MiB | 48.49 dB |
|                                          | modern-gif   |    3,780.1 ms | 4,075.9 ms |  2.96 MiB | 43.26 dB |

All nine default outputs had the same byte counts as in the previous run. gifkit's default output also matched its previous GIFs byte for byte. With `opaque-delta`, gifkit wrote **21.9%**, **63.2%**, and **17.7%** fewer bytes on the X animation, fixed-background, and full-frame motion samples, respectively. It produced smaller files than gifenc on all three samples and decoded to the same RGBA pixels as gifkit's default. See the [frame optimization options](../docs/encode.md#frame-optimization).

On the 512 × 512 baboon fixture, the stage medians over 100 iterations were 3.12 ms for quantization, 14.00 ms for palette mapping, and 3.31 ms for indexed frame encoding.

### Where the bytes go

- **Against modern-gif**, gifkit's default writes a local color table and the whole canvas for every frame. modern-gif writes one 768-byte global table, crops to the changed region, and can skip unchanged pixels inside it. On the fixed-background sample, gifkit's delta mode wrote rectangles covering 4.25% of the full frame area on average, compared with modern-gif's 6.83%. gifkit still wrote 29,184 bytes of color tables. The extra table bytes outweighed its smaller LZW payload. [modern-gif cropping](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/transformers/CropIndexedFrame.ts)
- **Against gifenc**, both defaults encode full frames. On the X animation and full-frame motion samples, the color tables took exactly the same space and nearly all of the size difference came from the compressed color indices. Feeding the same indices and minimum code size to both LZW encoders produced equal payload sizes on all three samples. On the fixed-background sample, approximately 70% of the default size difference came from gifkit's larger color tables. gifkit preserved every source pixel in that sample.

In a separate fixed-background run, quantizing the concatenated RGBA frames with `quantizeGifPalette(pixels, { maxColors: 255 })` and combining that `globalPalette` with `opaque-delta` produced **24.2 KiB at 70.46 dB**. Using delta with local palettes produced **55.7 KiB** and preserved every source pixel. The source contains 353 colors across the animation, so a single GIF color table requires quantization.

## Upstream compatibility

The CI compatibility job uses the `gifenc` checkout at `27db5b982dba701ca440b55ea36fad3999040973` and the `modern-gif` checkout at `ffb86f0384d58f14a4245aabf83873f253fa76b3`. It runs the gifenc indexed-color workflow and checks the 12 modern-gif fixtures against FFmpeg before and after re-encoding. It verifies decoded pixels, frame positions, delays, disposal, interlacing, and looping. It also checks the file size and per-frame color quality when re-encoding `test10.gif` with a shared 64-color palette. [gifenc examples](https://github.com/mattdesl/gifenc/tree/27db5b982dba701ca440b55ea36fad3999040973/test) · [modern-gif fixtures](https://github.com/qq15725/modern-gif/tree/ffb86f0384d58f14a4245aabf83873f253fa76b3/test/assets)

```sh
pnpm build
node tests/upstream/verify.ts /path/to/gifenc /path/to/modern-gif
```

### Browser verification

To check the upstream Canvas example with one thread and four Web Workers, install a tarball of `@ntnyq/gifkit` in a separate Vite project. Run `node tests/upstream/prepare-browser.ts /path/to/gifenc /path/to/consumer` and open `/upstream.html` in Chromium on that project's dev server. The page compares the encoded files byte for byte, checks a range decoded in a Web Worker against the browser's native decoder, and verifies transparency, cropping, and tint on browser image inputs.

## Feature differences

| Capability           | gifenc 1.0.3                                  | modern-gif 2.1.0                                                                                           | gifkit                                                                                                                                                                                            |
| -------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incremental encoding | Writes indexed frames to an in-memory buffer. | Accepts frames individually, then generates a global palette and encodes the retained frames on `flush()`. | `writeGif()` pulls frames from a sync or async iterable and waits for the destination after each chunk. Long exports can avoid holding the full set of RGBA frames or the finished GIF in memory. |
| Worker jobs          | Provides a multi-Web-Worker example.          | Supports a Web Worker URL, including Vite's `?url` import.                                                 | Provides browser and Node.js adapters with progress, cancellation, and automatic cleanup. Independent frames can run in parallel with ordered output and at most one in-flight frame per worker.  |
| Decoding             | Encoding only.                                | Reads metadata and decodes single frames, raw patches, or ranges. Batch decode returns an array.           | Yields frames on demand, including from a worker. Composited ranges process the earlier frames they depend on. Decode limits can cap canvas size, frame count, and decoded pixels.                |

[gifenc API](https://github.com/mattdesl/gifenc/tree/27db5b982dba701ca440b55ea36fad3999040973#api) · [modern-gif encoder](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/Encoder.ts) · [modern-gif decoder](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/decode-frames.ts)

- gifkit exposes standalone RGB and RGBA color utilities and owned GIF chunks. Feed packed RGB palettes and indices to `addIndexedFrame()` or `encodeGifFrameChunks()` when migrating indexed encoding from gifenc. [gifenc exports](https://github.com/mattdesl/gifenc/blob/27db5b982dba701ca440b55ea36fad3999040973/src/index.js)
- `encodeGifImages()` accepts browser sources directly. Select `opaque-delta` for opaque changed regions or `transparent-bounds` for transparent borders, and use `quantizeGifPalette()` to generate a shared palette when needed. Both quantization and mapping accept `premultipliedAlpha` and `tint`. [modern-gif options](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/options.ts) · [modern-gif cropping](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/transformers/CropIndexedFrame.ts)
- Full-canvas RGBA frames default to restoring the background after display, so a moving object on a transparent canvas can disappear from its old position. Indexed frames can specify their rectangle, transparent index, and disposal explicitly. [gifenc frame-position request](https://github.com/mattdesl/gifenc/pull/16) · [gifenc transparency report](https://github.com/mattdesl/gifenc/issues/15)
- Palette lookups check the full RGB key before reusing a cached result, which avoids incorrect matches when similar colors share a cache slot. [gifenc palette cache report](https://github.com/mattdesl/gifenc/issues/13)
- The decoder reads extension sub-blocks by length, preserving `0x00` bytes inside their payloads. The encoder rounds cumulative frame times to GIF's 10 ms units to limit timing drift. [modern-gif extension parsing report](https://github.com/qq15725/modern-gif/issues/9) · [Decoder regression tests](../tests/decode.test.ts) · [Encoder regression tests](../tests/encode.test.ts)

[Back to gifkit](../README.md)
