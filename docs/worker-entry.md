# @ntnyq/gifkit/worker/entry

This is the worker-side script for the [Web Worker adapter](./worker.md). Loading the module inside a dedicated worker calls `serveGifWorker(self)` and registers the GIF job handler. The module exports no methods or types.

## Vite worker script

Vite's `?worker` suffix turns the entry into a worker constructor that can be passed to the job's `createWorker` option. When compiling with TypeScript, make the `vite/client` declarations available for that import.

```ts
import { encodeGifInWorker } from '@ntnyq/gifkit/worker'
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'

const gif = await encodeGifInWorker(
  [{ pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 }],
  { width: 1, height: 1, createWorker: () => new GifWorker() },
)
```

## Bundled module worker

If your build tool bundles a local worker entry, import the script for its side effect inside that worker module.

```ts
// gif.worker.ts
import '@ntnyq/gifkit/worker/entry'
```

Use the local module in the calling thread's worker factory.

```ts
// main.ts
import { encodeGifInWorker } from '@ntnyq/gifkit/worker'

const createWorker = () =>
  new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' })

const gif = await encodeGifInWorker(
  [{ pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 }],
  { width: 1, height: 1, createWorker },
)
```

The build tool must resolve the package import in `gif.worker.ts` and emit the worker script. Use [`serveGifWorker()`](./worker.md#servegifworker) directly when the worker owns its setup, or use [`@ntnyq/gifkit/worker/node`](./worker-node.md) for Node.js worker threads.

[API index](./README.md)
