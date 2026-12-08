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

Run the Vitest comparison with a headerless file of consecutive, tightly packed 8-bit RGBA frames. Each frame occupies `width * height * 4` bytes, and all three encoders use 80 ms per frame and loop indefinitely. Vitest reports timing and throughput. A separate process per configuration measures peak RSS and produces the GIF for validation of output dimensions, frame count, delays, looping, and transparency. FFmpeg decodes the source and output for pixel comparison. The comparison also reports size and RGB PSNR.

```sh
npm install --prefix /path/to/baselines gifenc@1.0.3 modern-gif@2.1.0
GIFKIT_BENCH_BASELINES=/path/to/baselines GIFKIT_BENCH_RGBA=/path/to/sample.rgba \
  GIFKIT_BENCH_WIDTH=480 GIFKIT_BENCH_HEIGHT=480 GIFKIT_BENCH_RUNS=5 pnpm bench encode
```

Set both `GIFKIT_BENCH_BASELINES` and `GIFKIT_BENCH_RGBA` to enable the comparison. The suite skips when both are unset. It defaults to 3 iterations per configuration. In both suites, supply positive integers for `GIFKIT_BENCH_WIDTH`, `GIFKIT_BENCH_HEIGHT`, and any override of `GIFKIT_BENCH_RUNS`. [Encoding benchmark source](./encode.bench.ts)

## Recorded results

Each sample used the same RGBA input for all three libraries, with dithering disabled and five runs per configuration. The table records the original Node.js median timings. Each timed run returned the encoded GIF in memory. Worker timings include setup, transfers, and final assembly. gifkit used its default full-frame encoding. modern-gif used its default global palette and automatic cropping.

| Sample                                   | Library    | Single thread | One worker |  GIF size |
| ---------------------------------------- | ---------- | ------------: | ---------: | --------: |
| X animation, 350 × 262                   | gifkit     |       71.0 ms |    83.1 ms | 887.0 KiB |
|                                          | gifenc     |       94.8 ms |   104.0 ms | 787.9 KiB |
|                                          | modern-gif |      267.1 ms |   255.5 ms | 617.1 KiB |
| Fixed background, 350 × 262, 38 frames   | gifkit     |       39.0 ms |    49.8 ms | 151.2 KiB |
|                                          | gifenc     |       51.5 ms |    62.7 ms | 130.8 KiB |
|                                          | modern-gif |      188.5 ms |   193.3 ms |  31.8 KiB |
| Full-frame motion, 480 × 480, 240 frames | gifkit     |    1,114.9 ms | 1,147.9 ms |  4.20 MiB |
|                                          | gifenc     |    2,532.0 ms | 2,426.0 ms |  4.09 MiB |
|                                          | modern-gif |    4,005.2 ms | 3,859.2 ms |  2.96 MiB |

Across these samples, gifkit took **24–56% less time on a single thread** and **20–53% less time with one worker** than gifenc, the faster baseline in all cases. modern-gif produced the smallest GIF in all three tests. It already supports automatic cropping, a global palette, and separate color and alpha dithering. [modern-gif cropping](https://github.com/qq15725/modern-gif/blob/ffb86f0384d58f14a4245aabf83873f253fa76b3/src/transformers/CropIndexedFrame.ts) · [modern-gif dithering](https://github.com/qq15725/modern-gif/pull/8)

In a separate run on the fixed-background sample, enabling `frameOptimization: 'opaque-delta'` reduced gifkit's output from **151.2 KiB to 55.7 KiB**, a **63% reduction**. modern-gif produced **31.8 KiB** on the same sample. gifkit's delta mode works with fully opaque, full-canvas RGBA input. See [Frame optimization](../docs/encode.md#frame-optimization) for its requirements.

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
