# Benchmarks and compatibility

Run the benchmark commands from the repository root after installing the development dependencies. Both suites use the built package, Node.js, and `ffmpeg` on your `PATH`.

```sh
pnpm install --frozen-lockfile
pnpm build
```

## Encoding and decoding stages

Run the Vitest stage benchmarks with a single PNG and its actual dimensions. The suite measures palette quantization, GIF palette mapping with and without Floyd-Steinberg dithering, standalone RGB mapping, indexed frame encoding, and decoding the encoded frame to RGBA.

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

Set both `GIFKIT_BENCH_BASELINES` and `GIFKIT_BENCH_RGBA` to enable the comparison. The suite skips when both are unset. The comparison defaults to 3 iterations per configuration. In both suites, supply positive integers for `GIFKIT_BENCH_WIDTH`, `GIFKIT_BENCH_HEIGHT`, and any override of `GIFKIT_BENCH_RUNS`. [Encoding benchmark source](./encode.bench.ts)

With fully opaque input, set `GIFKIT_BENCH_OPAQUE_DELTA=1` to include `gifkit-delta`. Set `GIFKIT_BENCH_TWO_PASS=1` to include the `gifkit-hybrid` and `gifkit-shared` strategies. `GIFKIT_BENCH_SHARED_COLORS` sets the shared strategy's palette budget and defaults to 255. In the one-worker comparison, each two-pass strategy reads the input twice inside the worker and transfers the completed GIF back to the caller. [Encoder options](../docs/encode.md#encodegiftwopass)

## Recorded results

### December 15, 2026 · Palette mapping and decoding

Both builds ran on an Apple M5 Pro with macOS 27.2.1, Node.js 26.13.1, pnpm 12.28.0 and FFmpeg 9.1. The baseline was [`045c465`](https://github.com/ntnyq/gifkit/commit/045c465). Both builds used the same expanded [stage suite](./stages.bench.ts) and the 512 × 512 `baboon.png` from the [pinned gifenc checkout](#upstream-compatibility).

Times are arithmetic means of 100 runs per stage with warmup disabled. Negative changes indicate less time. Each mapping stage uses a precomputed palette. The standalone measurement uses `quantize(pixels, 256, { format: 'rgb444' })`. Decoding uses the GIF produced by the indexed encoding stage.

| Stage                              | Baseline | Optimized | Time change |
| ---------------------------------- | -------: | --------: | ----------: |
| Quantize RGBA                      |  3.34 ms |   3.23 ms |       −3.5% |
| Map pixels to GIF palette          | 14.22 ms |   8.76 ms |      −38.4% |
| Map with Floyd-Steinberg dithering | 41.07 ms |  18.44 ms |      −55.1% |
| Apply standalone RGB palette       | 80.76 ms |   9.57 ms |      −88.1% |
| Encode indexed frame               |  3.46 ms |   3.55 ms |       +2.5% |
| Decode indexed frame to RGBA       |  2.23 ms |   2.00 ms |      −10.5% |

### December 15, 2026 · Encoding a moving crop

The following commands generate 14 opaque 350 × 262 frames from the same PNG. Each frame moves the crop eight pixels to the right. Install the comparison packages as shown in [Encoding comparison](#encoding-comparison).

```sh
sample=$(mktemp -d)
ffmpeg -v error -loop 1 -i /path/to/gifenc/test/fixtures/baboon.png \
  -vf 'crop=350:262:8*n:100' -frames:v 14 -pix_fmt rgba -f rawvideo "$sample/pan.rgba"
GIFKIT_BENCH_BASELINES=/path/to/baselines GIFKIT_BENCH_RGBA="$sample/pan.rgba" \
  GIFKIT_BENCH_WIDTH=350 GIFKIT_BENCH_HEIGHT=262 GIFKIT_BENCH_RUNS=5 \
  GIFKIT_BENCH_OPAQUE_DELTA=1 GIFKIT_BENCH_TWO_PASS=1 pnpm bench encode
```

Each time is the mean of five runs, including input reads, GIF output in memory and, where applicable, worker startup and transfers. Dithering was disabled. The shared palette used up to 255 colors. The two rightmost columns apply to both builds of each gifkit strategy. For each strategy, the GIF from the optimized build matched the baseline byte for byte.

| Encoder       | Main thread, baseline | Main thread, optimized | One worker, baseline | One worker, optimized | GIF bytes | RGB PSNR |
| ------------- | --------------------: | ---------------------: | -------------------: | --------------------: | --------: | -------: |
| gifkit        |             166.88 ms |              112.49 ms |            195.06 ms |             142.58 ms | 1,238,834 | 33.42 dB |
| gifkit-delta  |             161.98 ms |              107.58 ms |            212.34 ms |             146.72 ms | 1,238,834 | 33.42 dB |
| gifkit-hybrid |             301.31 ms |              193.38 ms |            445.52 ms |             227.39 ms | 1,238,834 | 33.42 dB |
| gifkit-shared |              88.76 ms |               82.70 ms |            153.18 ms |             122.43 ms | 1,206,570 | 33.28 dB |

The default encoder took **32.6% less time on the main thread** and **26.9% less time with one worker**. The baseline hybrid worker timing had a relative margin of error of ±23.2%, the largest in this comparison.

The same benchmark run with the optimized build measured the following reference encoders.

| Encoder          | Main thread |  One worker | GIF bytes | RGB PSNR |
| ---------------- | ----------: | ----------: | --------: | -------: |
| gifenc 1.0.3     | 3,611.34 ms | 3,487.61 ms | 1,134,474 | 32.71 dB |
| modern-gif 2.1.0 |   628.33 ms |   592.86 ms | 1,218,708 | 32.15 dB |

### December 9, 2026 · Earlier animation samples

Measured on December 9, 2026 on an Apple M5 Pro with Node.js 26.13.1, FFmpeg 9.1, gifenc 1.0.3, and modern-gif 2.1.0. Each sample reused the external RGBA input from the previous comparison. All encoders ran with dithering disabled. Times are medians of five runs, including input reads and returning the GIF in memory. Worker timings include setup and transfers. The shared strategy used up to 255 colors for the first two samples and 127 for full-frame motion.

| Sample                                   | Encoder       | Single thread | One worker |  GIF size | RGB PSNR |
| ---------------------------------------- | ------------- | ------------: | ---------: | --------: | -------: |
| X animation, 350 × 262, 14 frames        | gifkit        |       58.4 ms |    99.4 ms | 887.0 KiB | 41.05 dB |
|                                          | gifkit-delta  |       58.0 ms |   107.2 ms | 692.6 KiB | 41.05 dB |
|                                          | gifkit-hybrid |      105.6 ms |   163.5 ms | 691.8 KiB | 41.05 dB |
|                                          | gifkit-shared |       45.5 ms |    94.9 ms | 539.7 KiB | 40.93 dB |
|                                          | gifenc        |       78.3 ms |   115.9 ms | 787.9 KiB | 37.76 dB |
|                                          | modern-gif    |      215.1 ms |   275.0 ms | 617.1 KiB | 40.18 dB |
| Fixed background, 350 × 262, 38 frames   | gifkit        |       31.4 ms |    74.9 ms | 151.2 KiB |        ∞ |
|                                          | gifkit-delta  |       26.0 ms |    71.8 ms |  55.7 KiB |        ∞ |
|                                          | gifkit-hybrid |       50.0 ms |   104.3 ms |  28.7 KiB |        ∞ |
|                                          | gifkit-shared |       43.9 ms |    89.7 ms |  24.2 KiB | 70.46 dB |
|                                          | gifenc        |       44.4 ms |    88.8 ms | 130.8 KiB | 67.84 dB |
|                                          | modern-gif    |      158.4 ms |   210.6 ms |  31.8 KiB | 82.97 dB |
| Full-frame motion, 480 × 480, 240 frames | gifkit        |    1,135.1 ms | 1,246.8 ms |  4.20 MiB | 48.86 dB |
|                                          | gifkit-delta  |    1,330.9 ms | 1,491.8 ms |  3.46 MiB | 48.86 dB |
|                                          | gifkit-hybrid |    2,568.7 ms | 2,742.7 ms |  3.46 MiB | 48.86 dB |
|                                          | gifkit-shared |    1,016.8 ms | 1,125.3 ms |  2.47 MiB | 43.76 dB |
|                                          | gifenc        |    2,410.4 ms | 2,478.2 ms |  4.09 MiB | 48.49 dB |
|                                          | modern-gif    |    3,820.6 ms | 3,891.9 ms |  2.96 MiB | 43.26 dB |

Hybrid reduced the fixed-background GIF by **48.5%** compared with `gifkit-delta` and preserved every source pixel. It shared one color table across 37 of 38 frames. Hybrid saved one table on the X animation and found no profitable reuse on full-frame motion. Decoded RGBA matched `gifkit-delta` on all three samples.

Shared produced GIFs **12.6%** and **16.7%** smaller than modern-gif for the X animation and full-frame motion, respectively, with higher RGB PSNR. Shared also gave the smallest fixed-background GIF, at 70.46 dB versus exact pixels with hybrid.

#### Where the bytes go

- On the fixed-background sample, gifkit's delta mode wrote rectangles covering 4.25% of the full frame area on average, compared with modern-gif's 6.83%. Hybrid reduced gifkit's color tables from 29,184 to 1,536 bytes while keeping the 26,899-byte LZW payload the same size. The source contains 353 colors across the animation, so the shared strategy quantized some source colors to fit one table. [modern-gif cropping](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/transformers/CropIndexedFrame.ts)
- **Against gifenc**, both defaults encode full frames. On the X animation and full-frame motion samples, the color tables took exactly the same space and nearly all of the size difference came from the compressed color indices. Feeding the same indices and minimum code size to both LZW encoders produced equal payload sizes on all three samples. On the fixed-background sample, approximately 70% of the default size difference came from gifkit's larger color tables. gifkit preserved every source pixel in that sample.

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
