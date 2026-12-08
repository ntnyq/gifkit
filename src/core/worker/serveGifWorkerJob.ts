import type { GifDecodedFrame } from '../../types/decoder'
import type { GifBytes } from '../../types/gif'
import { joinBytes } from '../../utils/byteView'
import { decodeGifFrames } from '../decode/decodeGifFrames'
import { GifEncoder } from '../encode/GifEncoder'
import { GifFrameEncoder } from '../encode/GifFrameEncoder'
import type { WorkerReply, WorkerRequest } from './protocol'

/**
 * Installs the worker-side state machine for GIF encode and decode requests
 * @param listen - Installs the handler for incoming requests
 * @param send - Posts replies with any buffers owned by the receiver
 *
 * @example
 *
 * ```typescript
 * let receive: (request: WorkerRequest) => void = () => {}
 * serveGifWorkerJob(handler => {
 *   receive = handler
 * }, reply => {
 *   console.log(reply.type)
 * })
 * receive({ type: 'pull' }) // Logs 'done' when there is no active job.
 * ```
 */
export function serveGifWorkerJob(
  listen: (handler: (request: WorkerRequest) => void) => void,
  send: (reply: WorkerReply, transfer: ArrayBuffer[]) => void,
): void {
  let encoder: GifFrameEncoder | undefined
  let gif: GifEncoder | undefined
  let chunks: Generator<GifBytes, void> | undefined
  let frames: Generator<GifDecodedFrame, void> | undefined

  function respondWithChunk(): void {
    const chunk = chunks?.next()

    if (!chunk || chunk.done) {
      chunks = undefined
      send({ type: 'done' }, [])
    } else {
      send({ type: 'chunk', bytes: chunk.value }, [chunk.value.buffer])
    }
  }

  listen(request => {
    try {
      switch (request.type) {
        case 'start-decode':
          chunks?.return()
          frames?.return()
          chunks = undefined
          encoder = undefined
          gif = undefined
          frames = decodeGifFrames(request.bytes, request.options)
          send({ type: 'ready' }, [])
          break
        case 'frame': {
          const { frame, options, output } = request

          // The first frame carries settings and starts a new encode session.
          if (options) {
            frames?.return()
            frames = undefined
            gif = output === 'gif' ? new GifEncoder(options) : undefined
            encoder = gif ? undefined : new GifFrameEncoder(options)
          }

          if (gif) {
            if ('pixels' in frame) {
              gif.addFrame(frame.pixels, frame)
            } else {
              gif.addIndexedFrame(frame)
            }

            send({ type: 'done' }, [])
            break
          }

          if (!encoder || chunks) {
            throw new Error('GIF worker is not ready for a frame')
          }

          if (output === 'frame') {
            const bytes = joinBytes(encoder.encode(frame))

            send({ type: 'chunk', bytes }, [bytes.buffer])
          } else {
            chunks = encoder.encode(frame)
            respondWithChunk()
          }

          break
        }
        case 'finish-encode': {
          if (!gif) {
            throw new Error('GIF worker has no buffered animation')
          }

          const bytes = gif.finish()

          gif = undefined
          send({ type: 'chunk', bytes }, [bytes.buffer])
          break
        }
        case 'pull': {
          if (!frames) {
            respondWithChunk()
            break
          }

          const frame = frames.next()

          if (frame.done) {
            frames = undefined
            send({ type: 'done' }, [])
          } else {
            send({ type: 'decoded', frame: frame.value }, [
              frame.value.pixels.buffer,
            ])
          }

          break
        }
      }
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))

      send(
        {
          type: 'error',
          name: failure.name,
          message: failure.message,
          ...(failure.stack && { stack: failure.stack }),
        },
        [],
      )
    }
  })
}
