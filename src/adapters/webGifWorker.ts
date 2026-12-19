import type { WorkerReply, WorkerRequest } from '../core/worker/protocol'
import { createWorkerJobs } from '../core/worker/runGifWorkerJob'
import { serveGifWorkerJob } from '../core/worker/serveGifWorkerJob'
// Direct type imports keep inferred declarations independent of the other platform's entry.
import type {
  GifWorkerEncodeOptions,
  GifWorkerOptions,
  GifWorkerProgress,
} from '../types/worker'

/**
 * Browser worker-side message transport
 */
export interface GifWorkerScope {
  /**
   * Sends a reply to the calling thread
   *
   * @param message - Protocol reply
   * @param transfer - Backing buffers whose ownership moves with the reply
   */
  postMessage(message: unknown, transfer: ArrayBuffer[]): void
  /**
   * Registers a listener for worker requests
   *
   * @param type - Worker message event name
   * @param listener - Callback that receives each request
   */
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<unknown>) => void,
  ): void
  /**
   * Removes a previously registered request listener
   *
   * @param type - Worker message event name
   * @param listener - The same callback previously registered
   */
  removeEventListener(
    type: 'message',
    listener: (event: MessageEvent<unknown>) => void,
  ): void
}

/**
 * Worker job helpers wired to browser Web Worker events and buffer transfers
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
   * import { encodeGifInWorker } from '@ntnyq/gifkit/worker'
   *
   * // gif.worker.js imports '@ntnyq/gifkit/worker/entry'.
   * const createWorker = () => new Worker(new URL('./gif.worker.js', import.meta.url), { type: 'module' })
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
   * import { writeGifInWorker } from '@ntnyq/gifkit/worker'
   *
   * // gif.worker.js imports '@ntnyq/gifkit/worker/entry'.
   * const createWorker = () => new Worker(new URL('./gif.worker.js', import.meta.url), { type: 'module' })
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
   * import { decodeGifFramesInWorker } from '@ntnyq/gifkit/worker'
   *
   * // gif.worker.js imports '@ntnyq/gifkit/worker/entry'.
   * const createWorker = () => new Worker(new URL('./gif.worker.js', import.meta.url), { type: 'module' })
   *
   * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
   * const bytes = encodeGif(frames, { width: 1, height: 1 })
   * for await (const frame of decodeGifFramesInWorker(bytes, { createWorker })) {
   *   console.log(frame.index) // => 0
   * }
   * ```
   */
  decodeGifFramesInWorker,
} = createWorkerJobs<Worker>(worker => ({
  post: (request, transfer) => worker.postMessage(request, transfer),
  listen(reply, failure) {
    function onMessage(event: MessageEvent<WorkerReply>) {
      reply(event.data)
    }

    function onError(event: ErrorEvent) {
      event.preventDefault()
      failure(
        event.error instanceof Error
          ? event.error
          : new Error(event.message || 'GIF worker failed'),
      )
    }

    function onMessageError() {
      failure(new Error('Could not deserialize a GIF worker response'))
    }

    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.addEventListener('messageerror', onMessageError)

    return () => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      worker.removeEventListener('messageerror', onMessageError)
    }
  },
  terminate: () => worker.terminate(),
}))

/**
 * Installs request handling for GIF jobs in a dedicated Web Worker
 * @param scope - Worker global scope or another compatible message transport
 *
 * @example
 *
 * ```typescript
 * import { serveGifWorker } from '@ntnyq/gifkit/worker'
 *
 * serveGifWorker(self) // Run inside the worker entry module to accept GIF jobs.
 * ```
 */
export function serveGifWorker(scope: GifWorkerScope) {
  serveGifWorkerJob(
    handler =>
      scope.addEventListener('message', event =>
        handler(event.data as WorkerRequest),
      ),
    (reply, transfer) => scope.postMessage(reply, transfer),
  )
}

export type { GifWorkerEncodeOptions, GifWorkerOptions, GifWorkerProgress }
