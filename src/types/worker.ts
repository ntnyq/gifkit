import type { GifEncoderOptions } from './encoder'

/**
 * Progress reported after a frame is written or decoded
 */
export interface GifWorkerProgress {
  /**
   * Number of completed frames
   */
  completedFrames: number
  /**
   * Total frame count when encoding from an array
   */
  totalFrames?: number
}

/**
 * Execution controls for browser and Node worker jobs
 *
 * @template WorkerHandle - The platform-specific worker returned by the factory
 */
export interface GifWorkerOptions<WorkerHandle> {
  /**
   * Creates a fresh, dedicated worker for the job. The job terminates it during
   * cleanup.
   */
  createWorker: () => WorkerHandle
  /**
   * Cancels the job and terminates its workers
   */
  signal?: AbortSignal
  /**
   * Whether to copy frame pixels, frame indices and source GIF bytes or detach
   * their entire transferable backing buffers. Shared and non-transferable
   * buffers are copied.
   *
   * @default 'copy'
   */
  inputOwnership?: 'copy' | 'transfer'
  /**
   * Receives progress on the calling thread after each frame completes
   */
  onProgress?: (progress: GifWorkerProgress) => void
}

/**
 * Encoder and transport settings for a worker job
 *
 * @template WorkerHandle - The platform-specific worker returned by the factory
 */
export interface GifWorkerEncodeOptions<WorkerHandle>
  extends GifWorkerOptions<WorkerHandle>, GifEncoderOptions {
  /**
   * Maximum workers for independently encoded frames. Opaque-delta jobs use one
   * worker.
   *
   * @default 1
   */
  workerCount?: number
}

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
