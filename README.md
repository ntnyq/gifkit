# gifkit

[![CI](https://github.com/ntnyq/gifkit/workflows/CI/badge.svg)](https://github.com/ntnyq/gifkit/actions)
[![NPM VERSION](https://img.shields.io/npm/v/@ntnyq/gifkit.svg)](https://www.npmjs.com/package/@ntnyq/gifkit)
[![NPM DOWNLOADS](https://img.shields.io/npm/dy/@ntnyq/gifkit.svg)](https://www.npmjs.com/package/@ntnyq/gifkit)
[![LICENSE](https://img.shields.io/github/license/ntnyq/gifkit.svg)](https://github.com/ntnyq/gifkit/blob/main/LICENSE)

Encode, decode, and stream GIFs in browsers, Web Workers, and Node.js. gifkit ships ES modules and TypeScript declarations with zero runtime dependencies.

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
