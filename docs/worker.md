# @ntnyq/gifkit/worker

Run encoding and decoding jobs off the browser's calling thread. Each job uses a factory that creates a fresh, dedicated `Worker` wired to [`@ntnyq/gifkit/worker/entry`](./worker-entry.md) or a custom worker script.

## `encodeGifInWorker()`

```ts
function encodeGifInWorker(
  frames: GifFrameSource,
  options: GifWorkerEncodeOptions<Worker>,
): Promise<GifBytes>
```

Accepts a synchronous or asynchronous iterable of RGBA or indexed frames and resolves to the finished GIF. This Vite example uses two workers for independent frames and reports progress on the calling thread.

```ts
import { encodeGifInWorker } from '@ntnyq/gifkit/worker'
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'

const frames = [
  { pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 },
  { pixels: Uint8Array.of(0, 0, 255, 255), delayMs: 200 },
]
const controller = new AbortController()
const gif = await encodeGifInWorker(frames, {
  width: 1,
  height: 1,
  loop: 0,
  createWorker: () => new GifWorker(),
  workerCount: 2,
  signal: controller.signal,
  onProgress({ completedFrames, totalFrames }) {
    console.log(completedFrames, totalFrames)
  },
})
```

Call `controller.abort()` from the calling thread to cancel an active job.

## `writeGifInWorker()`

```ts
function writeGifInWorker(
  frames: GifFrameSource,
  options: GifWorkerEncodeOptions<Worker>,
  writeChunk: GifChunkWriter,
): Promise<void>
```

Writes owned GIF chunks in file order and awaits the sink before advancing the output. The caller manages the sink's lifecycle.

```ts
import type { GifFrameSource } from '@ntnyq/gifkit'
import { writeGifInWorker } from '@ntnyq/gifkit/worker'
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'

async function writeAnimation(
  frames: GifFrameSource,
  writable: WritableStream<Uint8Array>,
) {
  const writer = writable.getWriter()
  try {
    await writeGifInWorker(
      frames,
      { width: 480, height: 270, createWorker: () => new GifWorker() },
      chunk => writer.write(chunk),
    )
    await writer.close()
  } catch (error) {
    await writer.abort(error)
    throw error
  } finally {
    writer.releaseLock()
  }
}
```

## `decodeGifFramesInWorker()`

```ts
function decodeGifFramesInWorker(
  source: GifByteSource,
  options: GifWorkerOptions<Worker> & GifDecodeFramesOptions,
): AsyncGenerator<GifDecodedFrame, void>
```

Decodes on demand, returning one owned RGBA frame per pull. The range, modes, and limits match [`decodeGifFrames()`](./decode.md#decodegifframes). A single worker keeps the state for the entire decode job.

```ts
import { decodeGifFramesInWorker } from '@ntnyq/gifkit/worker'
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'

const bytes = await (await fetch('/animation.gif')).arrayBuffer()
for await (const frame of decodeGifFramesInWorker(bytes, {
  createWorker: () => new GifWorker(),
  startFrame: 2,
  endFrameExclusive: 5,
  limits: { maxCanvasPixels: 1920 * 1080 },
})) {
  console.log(frame.index, frame.delayMs, frame.width, frame.height)
}
```

## `serveGifWorker()`

Call `serveGifWorker(scope: GifWorkerScope): void` inside a custom worker to install the job message handler. The bundled entry calls it when the script loads.

```ts
// gif.worker.ts
import { serveGifWorker } from '@ntnyq/gifkit/worker'

declare const self: DedicatedWorkerGlobalScope

serveGifWorker(self)
```

Compile the worker script with TypeScript's Web Worker library types and point the calling thread's factory at the compiled module.

## Worker options and types

These controls apply to both the browser and [Node.js](./worker-node.md) adapters.

| Type or option                                       | Behavior                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GifWorkerOptions<WorkerHandle>`                     | Contains `createWorker`, `signal`, `inputOwnership`, and `onProgress`. The generic parameter is the platform's native worker handle.                                                                                                                                                         |
| `createWorker: () => WorkerHandle`                   | Required. Return a fresh, dedicated worker on each call. Jobs terminate their workers on completion, failure, abort, or when the caller closes frame iteration early.                                                                                                                        |
| `signal?: AbortSignal`                               | Cancels the job and triggers worker cleanup.                                                                                                                                                                                                                                                 |
| `inputOwnership?: 'copy' \| 'transfer'`              | Defaults to `'copy'`, keeping the caller's input buffers readable. `'transfer'` detaches the entire transferable backing buffer for frame pixels, indices, or GIF bytes, even for an offset view. Other views of that buffer detach with it. Shared and non-transferable buffers are copied. |
| `onProgress?: (progress: GifWorkerProgress) => void` | Runs on the calling thread after each completed frame.                                                                                                                                                                                                                                       |
| `GifWorkerProgress`                                  | `{ completedFrames: number, totalFrames?: number }`. The total is supplied when the encoder receives an array.                                                                                                                                                                               |
| `GifWorkerEncodeOptions<WorkerHandle>`               | Combines `GifWorkerOptions<WorkerHandle>` and [`GifEncoderOptions`](./encode.md#gifencoderoptions), adding `workerCount?: number`.                                                                                                                                                           |
| `workerCount?: number`                               | Maximum worker count for independent encoding. Defaults to 1. Parallel encoding preserves file order with at most one in-flight frame per worker. Opaque-delta encoding uses one worker to preserve state across frames.                                                                     |
| `GifWorkerScope`                                     | Worker-side transport with `postMessage()` and `addEventListener()` / `removeEventListener()` for `'message'`. A dedicated browser worker's global scope satisfies this interface.                                                                                                           |

Related frame and byte types come from [`@ntnyq/gifkit`](./encode.md#frame-and-byte-types). Decode input, options, and frame types come from [`@ntnyq/gifkit/decode`](./decode.md#types-and-options). If you already manage your own worker messages, you can call the encoder or decoder directly inside that worker.

[API index](./README.md) · [Node.js worker adapter](./worker-node.md)
