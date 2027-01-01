<div align="center">

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./playground/public/gifkit.svg" />
  <img src="./docs/logo.gif" width="88" height="88" alt="" />
</picture>

# gifkit

[![CI](https://github.com/ntnyq/gifkit/workflows/CI/badge.svg)](https://github.com/ntnyq/gifkit/actions)
[![NPM VERSION](https://img.shields.io/npm/v/@ntnyq/gifkit.svg)](https://www.npmjs.com/package/@ntnyq/gifkit)
[![NPM DOWNLOADS](https://img.shields.io/npm/dy/@ntnyq/gifkit.svg)](https://www.npmjs.com/package/@ntnyq/gifkit)
[![LICENSE](https://img.shields.io/github/license/ntnyq/gifkit.svg)](https://github.com/ntnyq/gifkit/blob/main/LICENSE)

Encode, decode, and stream GIFs in browsers, Web Workers, and Node.js. gifkit ships ES modules and TypeScript declarations with zero runtime dependencies.

[Try the interactive playground](https://gifkit.ntnyq.dev)

</div>

## 📦 Installation

```sh
npm install @ntnyq/gifkit
```

```sh
yarn add @ntnyq/gifkit
```

```sh
pnpm add @ntnyq/gifkit
```

## ✨ Features

- 🧩 Encode RGBA or indexed frames and stream GIF chunks from synchronous or asynchronous frame sources.
- 🔍 Read GIF metadata and lazily decode composited frames or image patches with configurable resource limits.
- 🎨 Reuse color palettes and control transparency and dithering.
- ✂️ Reduce output size by cropping opaque frames to changed regions or trimming transparent borders.
- 🖼️ Encode browser images from canvases, video frames, blobs, or URLs.
- ⚙️ Run jobs in Web Workers or Node.js worker threads, with progress, cancellation, and parallel encoding for independent frames.

## Playground

Run the Vue playground from the repository root with the pinned pnpm version.

```sh
pnpm install --frozen-lockfile
pnpm playground
```

Start with Pixel Sunset in Animation Studio. Compare the source with the
encoded GIF, inspect individual frames, try four dithering modes, measure
frame optimization, edit a palette, or test transparency.
Video to GIF accepts local video and includes three silent sample clips.
Worker Benchmark compares main-thread, single-worker, parallel, two-pass,
and streaming encoders on the same frames. Files stay in the browser.

Each example has a shareable URL. Use the link button to copy the current
settings. Local files stay on your device. A shared link opens a built-in scene.

- [Image Sequence](https://gifkit.ntnyq.dev/image-sequence) combines images with per-frame timing.
- [GIF Editor](https://gifkit.ntnyq.dev/gif-editor) trims, reorders and retimes frames.
- [Sprite Sheet](https://gifkit.ntnyq.dev/sprite-sheet) converts between GIF and PNG grids and exports JSON coordinates.
- [Disposal Lab](https://gifkit.ntnyq.dev/disposal-lab?stage=after) compares canvas states after frame disposal.
- [Palette Strategy](https://gifkit.ntnyq.dev/palette-strategy?colors=16) compares four encodings on the same source.

The interface follows the browser language by default. Use the header to
switch between English, Simplified Chinese, Traditional Chinese, Japanese,
and Korean or to toggle the color theme. Translations live in
`playground/src/i18n/` and use scoped keys such as `video.generate`.

The playground uses the library source directly. Run `pnpm playground:typecheck`
to check the Vue app and `pnpm playground:build` to generate `playground/dist/`.
For Vercel deployments, use the repository root as the project root so the
build can access both the playground and the library source.

## Animated logo

Edit the artwork in [gifkit.svg](./playground/public/gifkit.svg). Keep the three
squares as `<rect>` elements and use two `#RRGGBB` stops per gradient.
The constants at the top of [generateLogo.ts](./scripts/generateLogo.ts) control
the output size, timing, and motion.

Run `pnpm generate:logo` from the repository root to build gifkit and overwrite
[docs/logo.gif](./docs/logo.gif). Run `pnpm test tests/logo.test.ts` to verify the result.

## 📚 Docs

Read [API documentation](https://github.com/ntnyq/gifkit/blob/v0.2.0/docs/README.md)

## ▶️ Usage

```ts
import { encodeGif } from '@ntnyq/gifkit'

const size = { width: 128, height: 64 }
const globalPalette = { colors: Uint8Array.of(255, 0, 0, 0, 0, 255) } // 0 = red, 1 = blue
const redLeft = Uint8Array.from(
  { length: size.width * size.height },
  (_, pixel) => (pixel % size.width < size.width / 2 ? 0 : 1),
)

const gif = encodeGif(
  [
    { indices: redLeft, delayMs: 200 },
    { indices: redLeft.map(index => 1 - index), delayMs: 400 },
  ],
  { ...size, globalPalette, loop: 0 },
)
```

![Red and blue squares swapping left and right in a loop](https://raw.githubusercontent.com/ntnyq/gifkit/v0.2.0/docs/usage-preview.gif)

`loop: 0` repeats the animation indefinitely.

## 🔗 Links

- [Benchmarks and compatibility](https://github.com/ntnyq/gifkit/blob/v0.2.0/benchmarks/README.md)

## 📄 License

[MIT](./LICENSE) License © 2026-PRESENT [ntnyq](https://github.com/ntnyq)
