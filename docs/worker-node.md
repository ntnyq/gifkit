# @ntnyq/gifkit/worker/node

Use the Node.js adapter with `Worker` and `MessagePort` from `node:worker_threads`. The calling thread supplies a worker factory. The worker module installs the gifkit message handler on its parent port.

## `serveGifWorker()`

`serveGifWorker(port: MessagePort): void` installs the worker-side job handler. Put the following worker module beside the calling script.

```js
// gif.worker.mjs
import { parentPort } from 'node:worker_threads'
import { serveGifWorker } from '@ntnyq/gifkit/worker/node'

if (parentPort) {
  serveGifWorker(parentPort)
}
```

## Job functions

| Function                                                                          | Options and result                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `encodeGifInWorker(frames, options): Promise<GifBytes>`                           | Accepts `GifFrameSource` and `GifWorkerEncodeOptions<Worker>`. Resolves to the complete GIF.                                                                                                               |
| `writeGifInWorker(frames, options, writeChunk): Promise<void>`                    | Accepts the same inputs plus a `GifChunkWriter`. Awaits the sink for each owned byte chunk.                                                                                                                |
| `decodeGifFramesInWorker(source, options): AsyncGenerator<GifDecodedFrame, void>` | Accepts `GifByteSource` and `GifWorkerOptions<Worker> & GifDecodeFramesOptions`. Yields one owned RGBA frame per pull. The iterator cleans up the worker when closed, including when the loop exits early. |

The following script encodes to memory, streams an independent job to a file and decodes the first frame from the in-memory GIF. Each factory call starts a new thread.

```js
// main.mjs
import { open } from 'node:fs/promises'
import { Worker } from 'node:worker_threads'
import {
  decodeGifFramesInWorker,
  encodeGifInWorker,
  writeGifInWorker,
} from '@ntnyq/gifkit/worker/node'

const createWorker = () =>
  new Worker(new URL('./gif.worker.mjs', import.meta.url))
const frames = [
  { pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 },
  { pixels: Uint8Array.of(0, 0, 255, 255), delayMs: 200 },
]
const options = { width: 1, height: 1, loop: 0, createWorker }

const gif = await encodeGifInWorker(frames, {
  ...options,
  onProgress: ({ completedFrames }) => console.log('Encoded', completedFrames),
})

const file = await open('animation.gif', 'w')
try {
  await writeGifInWorker(frames, options, chunk => file.writeFile(chunk))
} finally {
  await file.close()
}

for await (const frame of decodeGifFramesInWorker(gif, {
  createWorker,
  endFrameExclusive: 1,
})) {
  console.log(frame.index, frame.delayMs, [...frame.pixels])
}
```

## Types and lifecycle

This entry exports `GifWorkerOptions<WorkerHandle>`, `GifWorkerEncodeOptions<WorkerHandle>`, and `GifWorkerProgress`. Use `Worker` from `node:worker_threads` for `WorkerHandle`. See [Worker options and types](./worker.md#worker-options-and-types) for cancellation, progress, buffer ownership, and parallel encoding.

Copying is the default, so the example can reuse `frames` across jobs. In transfer mode, the whole transferable backing buffer is detached. For Node.js buffers backed by shared or non-transferable storage, the selected input is copied instead.

[API index](./README.md) · [Web Worker adapter](./worker.md)
