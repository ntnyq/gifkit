import type {
  GifDecodeFramesOptions,
  GifDecodedFrame,
} from '../../types/decoder'
import type { GifEncoderOptions, GifFrame } from '../../types/encoder'
import type { GifBytes } from '../../types/gif'

/**
 * Worker response granularity. Use `'chunks'` for pull-based output, `'frame'` for independent frame blocks, or `'gif'` to buffer the complete animation.
 */
export type WorkerFrameOutput = 'chunks' | 'frame' | 'gif'

/**
 * Requests that initialize decoding, submit a frame, pull output or finalize a buffered GIF
 */
export type WorkerRequest =
  | { type: 'start-decode'; bytes: Uint8Array; options: GifDecodeFramesOptions }
  | {
      type: 'frame'
      frame: GifFrame
      output: WorkerFrameOutput
      options?: GifEncoderOptions
    }
  | { type: 'pull' | 'finish-encode' }

/**
 * Replies carrying status, transferable data or a serialized job error
 */
export type WorkerReply =
  | { type: 'ready' | 'done' }
  | { type: 'chunk'; bytes: GifBytes }
  | { type: 'decoded'; frame: GifDecodedFrame }
  | { type: 'error'; name: string; message: string; stack?: string }

/**
 * Worker transport shared by the browser and Node adapters
 */
export interface WorkerConnection {
  /**
   * Posts one request to the worker
   * @param request - GIF worker protocol message
   * @param transfer - Backing buffers to move with the request
   */
  post(request: WorkerRequest, transfer: ArrayBuffer[]): void
  /**
   * Subscribes to replies and transport failures
   * @param reply - Receives protocol replies
   * @param failure - Receives an error from the transport
   * @returns A callback that removes the listeners
   */
  listen(
    reply: (reply: WorkerReply) => void,
    failure: (error: Error) => void,
  ): () => void
  /**
   * Stops the dedicated worker
   */
  terminate(): void
}
