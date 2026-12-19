import * as workerThreads from 'node:worker_threads'
import type { MessagePort, Worker } from 'node:worker_threads'
import type { WorkerReply } from '../core/worker/protocol'
import { createWorkerJobs } from '../core/worker/runGifWorkerJob'
import { serveGifWorkerJob } from '../core/worker/serveGifWorkerJob'
// Direct type imports keep inferred declarations independent of the other platform's entry.
import type {
  GifWorkerEncodeOptions,
  GifWorkerOptions,
  GifWorkerProgress,
} from '../types/worker'

/**
 * Worker job helpers wired to Node's `worker_threads` transport
 */
export const {
  /**
   * Encodes frames in workers and returns the complete GIF
   * @param frames - Synchronous or asynchronous input frames in playback order
   * @param options - Encoder settings, worker factory and optional execution controls
   * @returns Owned bytes for the complete GIF
   *
   * @example
   *
   * ```typescript
   * import { Worker } from 'node:worker_threads'
   * import { encodeGifInWorker } from '@ntnyq/gifkit/worker/node'
   *
   * // gif.worker.mjs installs serveGifWorker on its parent port.
   * const createWorker = () => new Worker(new URL('./gif.worker.mjs', import.meta.url))
   *
   * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
   * const bytes = await encodeGifInWorker(frames, { width: 1, height: 1, createWorker })
   * console.log(bytes.at(-1)) // => 59 (the GIF trailer)
   * ```
   */
  encodeGifInWorker,
  /**
   * Encodes frames in workers and writes chunks in file order with sink backpressure
   * @param frames - Synchronous or asynchronous input frames in playback order
   * @param options - Encoder settings, worker factory and optional execution controls
   * @param writeChunk - Sink that can retain chunks and return a promise for backpressure
   * @returns A promise that resolves after the sink accepts the trailer
   *
   * @example
   *
   * ```typescript
   * import { Worker } from 'node:worker_threads'
   * import { writeGifInWorker } from '@ntnyq/gifkit/worker/node'
   *
   * // gif.worker.mjs installs serveGifWorker on its parent port.
   * const createWorker = () => new Worker(new URL('./gif.worker.mjs', import.meta.url))
   *
   * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
   * const chunks: Uint8Array[] = []
   * await writeGifInWorker(frames, { width: 1, height: 1, createWorker }, chunk => {
   *   chunks.push(chunk)
   * })
   * console.log(chunks.at(-1)?.[0]) // => 59 (the GIF trailer)
   * ```
   */
  writeGifInWorker,
  /**
   * Decodes one RGBA frame per pull and terminates the worker when iteration ends
   * @param source - GIF buffer or view of the GIF's byte range
   * @param options - Worker factory, execution controls, output layout and frame range
   * @yields Decoded frames with owned RGBA buffers
   *
   * @example
   *
   * ```typescript
   * import { encodeGif } from '@ntnyq/gifkit'
   * import { Worker } from 'node:worker_threads'
   * import { decodeGifFramesInWorker } from '@ntnyq/gifkit/worker/node'
   *
   * // gif.worker.mjs installs serveGifWorker on its parent port.
   * const createWorker = () => new Worker(new URL('./gif.worker.mjs', import.meta.url))
   *
   * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
   * const bytes = encodeGif(frames, { width: 1, height: 1 })
   * for await (const frame of decodeGifFramesInWorker(bytes, { createWorker })) {
   *   console.log(frame.index) // => 0
   * }
   * ```
   */
  decodeGifFramesInWorker,
} = createWorkerJobs<Worker>(
  worker => ({
    post: (request, transfer) => worker.postMessage(request, transfer),
    listen(reply, failure) {
      function onMessage(message: WorkerReply) {
        reply(message)
      }

      function onMessageError() {
        failure(new Error('Could not deserialize a GIF worker response'))
      }

      function onExit(code: number) {
        failure(new Error(`GIF worker exited unexpectedly with code ${code}`))
      }

      worker.on('message', onMessage)
      worker.on('messageerror', onMessageError)
      worker.on('error', failure)
      worker.on('exit', onExit)

      return () => {
        worker.off('message', onMessage)
        worker.off('messageerror', onMessageError)
        worker.off('error', failure)
        worker.off('exit', onExit)
      }
    },
    terminate() {
      worker.terminate()
    },
  }),
  buffer => !workerThreads.isMarkedAsUntransferable?.(buffer),
)

/**
 * Installs request handling for GIF jobs in a Node worker
 * @param port - Worker-side message port, typically `parentPort`
 *
 * @example
 *
 * ```typescript
 * import { parentPort } from 'node:worker_threads'
 * import { serveGifWorker } from '@ntnyq/gifkit/worker/node'
 *
 * if (parentPort) {
 *   serveGifWorker(parentPort) // This worker can now accept GIF jobs.
 * }
 * ```
 */
export function serveGifWorker(port: MessagePort) {
  serveGifWorkerJob(
    handler => port.on('message', handler),
    (reply, transfer) => port.postMessage(reply, transfer),
  )
}

export type { GifWorkerEncodeOptions, GifWorkerOptions, GifWorkerProgress }
