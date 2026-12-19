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
