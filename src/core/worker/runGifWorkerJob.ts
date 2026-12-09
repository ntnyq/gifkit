/* oxlint-disable eslint/no-await-in-loop -- Worker requests and sink writes must settle in sequence to preserve order and backpressure. */

import type {
  GifByteSource,
  GifDecodeFramesOptions,
  GifDecodedFrame,
} from '../../types/decoder'
import type {
  GifChunkWriter,
  GifFrame,
  GifFrameSource,
} from '../../types/encoder'
import type { GifBytes } from '../../types/gif'
import type {
  GifWorkerEncodeOptions,
  GifWorkerOptions,
} from '../../types/worker'
import { byteView, joinBytes } from '../../utils/byteView'
import { createFrameDelay } from '../../utils/frameDelay'
import { checkInteger } from '../../utils/validation'
import { snapshotEncoderOptions } from '../encode/GifFrameEncoder'
import { writeGifHeader, writeGifTrailer } from '../encode/writeGifBlocks'
import type { WorkerConnection, WorkerReply, WorkerRequest } from './protocol'

/**
 * Rejects promptly when an operation's signal is aborted
 * @template T - The resolved operation result
 * @param signal - Optional source of the cancellation reason
 * @param operation - Work to invoke while the signal is active
 * @returns A promise that settles with the operation or the abort reason
 */
function abortable<T>(
  signal: AbortSignal | undefined,
  operation: () => T | PromiseLike<T>,
): Promise<T> {
  if (!signal) {
    return Promise.resolve().then(operation)
  }

  return new Promise((resolve, reject) => {
    signal.throwIfAborted()

    function abort() {
      reject(signal?.reason)
    }

    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted()

        return operation()
      })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
  })
}

/**
 * Associates a dedicated transport with a single outstanding request and its cleanup
 * @param connection - Transport attached to one worker
 * @param signal - Optional signal that closes the connection
 * @param onTransportFailure - Notifies the job of a transport error even between requests
 * @returns Operations to issue requests sequentially and close the worker
 */
function connect(
  connection: WorkerConnection,
  signal: AbortSignal | undefined,
  onTransportFailure?: (error: Error) => void,
) {
  let failure: Error | undefined
  let pending:
    | { resolve: (reply: WorkerReply) => void; reject: (error: Error) => void }
    | undefined
  const unlisten = connection.listen(
    reply => {
      const request = pending

      pending = undefined

      if (reply.type === 'error') {
        const error =
          reply.name === 'RangeError'
            ? new RangeError(reply.message)
            : new Error(reply.message)

        error.name = reply.name

        if (reply.stack) {
          error.stack = reply.stack
        }

        request?.reject(error)
      } else {
        request?.resolve(reply)
      }
    },
    error => {
      failure = error
      const request = pending

      pending = undefined
      request?.reject(error)
      onTransportFailure?.(error)
    },
  )
  let closed = false

  function close() {
    if (closed) {
      return
    }

    closed = true
    const request = pending

    pending = undefined
    request?.reject(
      signal?.aborted ? signal.reason : new Error('GIF worker was closed'),
    )
    signal?.removeEventListener('abort', close)
    unlisten()
    connection.terminate()
  }

  signal?.addEventListener('abort', close, { once: true })

  if (signal?.aborted) {
    close()
  }

  return {
    request(message: WorkerRequest, transfer: ArrayBuffer[] = []) {
      return abortable(
        signal,
        () =>
          new Promise<WorkerReply>((resolve, reject) => {
            if (failure) {
              throw failure
            }

            pending = { resolve, reject }

            try {
              connection.post(message, transfer)
            } catch (error) {
              pending = undefined

              throw error
            }
          }),
      )
    },
    close,
  }
}

/**
 * Copies frame data backed by shared or non-transferable storage before submitting it
 * @param frame - Incoming indexed or RGBA frame
 * @param canTransfer - Adapter check for backing buffers marked non-transferable
 * @returns The original frame when transferable, or a frame with copied pixel or index data
 */
function prepareFrame(
  frame: GifFrame,
  canTransfer: (buffer: ArrayBuffer) => boolean,
): GifFrame {
  if ('pixels' in frame) {
    const { pixels } = frame

    return pixels.buffer instanceof ArrayBuffer && canTransfer(pixels.buffer)
      ? frame
      : { ...frame, pixels: new Uint8Array(pixels) }
  }

  const { indices } = frame

  return indices.buffer instanceof ArrayBuffer && canTransfer(indices.buffer)
    ? frame
    : { ...frame, indices: new Uint8Array(indices) }
}

/**
 * Builds the encode, stream and decode helpers for a worker transport
 * @template Handle - Native worker handle created by the caller
 * @param open - Adapts the native handle to GIF worker messaging
 * @param canTransfer - Checks whether an ArrayBuffer is transferable on this platform
 * @returns The platform's three caller-side job helpers
 *
 * @example
 *
 * ```typescript
 * const jobs = createWorkerJobs<Worker>(openWebWorkerConnection)
 * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255) }]
 * const bytes = await jobs.encodeGifInWorker(frames, { width: 1, height: 1, createWorker })
 * console.log(bytes.at(-1)) // => 59 (the GIF trailer)
 * ```
 */
export function createWorkerJobs<Handle>(
  open: (handle: Handle) => WorkerConnection,
  canTransfer: (buffer: ArrayBuffer) => boolean = () => true,
) {
  function writeGifJob(
    frames: GifFrameSource,
    options: GifWorkerEncodeOptions<Handle>,
  ): Promise<GifBytes>

  function writeGifJob(
    frames: GifFrameSource,
    options: GifWorkerEncodeOptions<Handle>,
    writeChunk: GifChunkWriter,
  ): Promise<void>

  async function writeGifJob(
    frames: GifFrameSource,
    options: GifWorkerEncodeOptions<Handle>,
    writeChunk?: GifChunkWriter,
  ): Promise<GifBytes | void> {
    const {
      createWorker,
      signal,
      onProgress,
      inputOwnership,
      workerCount = 1,
      ...encoderOptions
    } = options

    signal?.throwIfAborted()
    checkInteger(workerCount, 1, Number.MAX_SAFE_INTEGER, 'workerCount')
    const settings = snapshotEncoderOptions(encoderOptions)
    const header = writeGifHeader(settings)
    const parallel =
      workerCount > 1 && settings.frameOptimization !== 'opaque-delta'
    const limit = parallel ? workerCount : 1
    const output = parallel ? 'frame' : writeChunk ? 'chunks' : 'gif'
    const collected: GifBytes[] = []
    const sink =
      writeChunk ??
      ((chunk: GifBytes) => {
        collected.push(chunk)
      })
    const workers: ReturnType<typeof connect>[] = []
    const queue: {
      worker: ReturnType<typeof connect>
      reply: Promise<WorkerReply>
    }[] = []
    const input =
      Symbol.asyncIterator in frames
        ? frames[Symbol.asyncIterator]()
        : frames[Symbol.iterator]()
    const nextDelay = createFrameDelay()
    const transferInput = inputOwnership === 'transfer'
    const totalFrames = Array.isArray(frames) ? frames.length : undefined
    const controller = new AbortController()
    const jobSignal = controller.signal
    let completedFrames = 0
    let done = false

    function failJob(error: unknown): void {
      controller.abort(error)
    }

    function abortJob(): void {
      failJob(signal?.reason)
    }

    async function startFrame(
      worker?: ReturnType<typeof connect>,
    ): Promise<void> {
      const next = await abortable(jobSignal, () => input.next())

      jobSignal.throwIfAborted()

      if (next.done) {
        done = true

        return
      }

      const isNewWorker = !worker

      if (!worker) {
        worker = connect(open(createWorker()), jobSignal, failJob)
        workers.push(worker)
      }

      const inputFrame = prepareFrame(next.value, canTransfer)
      // Independent workers need delays rounded in playback order on the calling thread.
      const frame = parallel
        ? { ...inputFrame, delayMs: nextDelay(inputFrame.delayMs) * 10 }
        : inputFrame
      const pixels = 'pixels' in frame ? frame.pixels : frame.indices
      const transfer =
        transferInput && pixels.buffer instanceof ArrayBuffer
          ? [pixels.buffer]
          : []
      const reply = worker.request(
        {
          type: 'frame',
          frame,
          output,
          ...(isNewWorker && { options: settings }),
        },
        transfer,
      )

      // A frame can fail while the job is waiting for input, the sink, or an earlier worker.
      void reply.catch(failJob)
      queue.push({ worker, reply })
    }

    try {
      signal?.addEventListener('abort', abortJob, { once: true })

      if (signal?.aborted) {
        abortJob()
      }

      while (!done && queue.length < limit) {
        await startFrame()
      }

      if (queue.length === 0) {
        throw new RangeError('A GIF must contain at least one frame')
      }

      if (output !== 'gif') {
        await abortable(jobSignal, () => sink(header))
      }

      // Process replies in submission order even when later workers finish first.
      while (queue.length > 0) {
        const { worker, reply } = queue.shift()!
        let response = await reply

        while (response.type === 'chunk') {
          const { bytes } = response

          await abortable(jobSignal, () => sink(bytes))

          if (output === 'frame') {
            break
          }

          response = await worker.request({ type: 'pull' })
        }

        if (response.type !== (output === 'frame' ? 'chunk' : 'done')) {
          throw new Error('Unexpected GIF worker encode response')
        }

        jobSignal.throwIfAborted()
        completedFrames++
        onProgress?.(
          totalFrames === undefined
            ? { completedFrames }
            : { completedFrames, totalFrames },
        )

        if (!done) {
          await startFrame(worker)
        }
      }

      if (output === 'gif') {
        const result = await workers[0]!.request({ type: 'finish-encode' })

        if (result.type !== 'chunk') {
          throw new Error('Unexpected GIF worker finalization response')
        }

        return result.bytes
      }

      await abortable(jobSignal, () => sink(writeGifTrailer()))

      if (!writeChunk) {
        return joinBytes(collected)
      }
    } finally {
      signal?.removeEventListener('abort', abortJob)

      for (const worker of workers) {
        worker.close()
      }

      if (!done) {
        // An async source can still have a pending next() after cancellation.
        try {
          void Promise.resolve(input.return?.()).catch(() => {})
        } catch {
          // Preserve the job failure if closing the upstream source also fails.
        }
      }
    }
  }

  function writeGifInWorker(
    frames: GifFrameSource,
    options: GifWorkerEncodeOptions<Handle>,
    writeChunk: GifChunkWriter,
  ): Promise<void> {
    return writeGifJob(frames, options, writeChunk)
  }

  function encodeGifInWorker(
    frames: GifFrameSource,
    options: GifWorkerEncodeOptions<Handle>,
  ): Promise<GifBytes> {
    return writeGifJob(frames, options)
  }

  async function* decodeGifFramesInWorker(
    source: GifByteSource,
    options: GifWorkerOptions<Handle> & GifDecodeFramesOptions,
  ): AsyncGenerator<GifDecodedFrame, void> {
    const {
      createWorker,
      signal,
      inputOwnership,
      onProgress,
      mode,
      limits,
      startFrame,
      endFrameExclusive,
    } = options

    signal?.throwIfAborted()
    const worker = connect(open(createWorker()), signal)

    try {
      const view = byteView(source)
      const bytes =
        view.buffer instanceof ArrayBuffer && canTransfer(view.buffer)
          ? view
          : new Uint8Array(view)
      const transfer =
        inputOwnership === 'transfer' && bytes.buffer instanceof ArrayBuffer
          ? [bytes.buffer]
          : []
      const ready = await worker.request(
        {
          type: 'start-decode',
          bytes,
          options: {
            ...(mode !== undefined && { mode }),
            ...(limits !== undefined && { limits }),
            ...(startFrame !== undefined && { startFrame }),
            ...(endFrameExclusive !== undefined && { endFrameExclusive }),
          },
        },
        transfer,
      )

      if (ready.type !== 'ready') {
        throw new Error('GIF worker did not start decoding')
      }

      let completedFrames = 0

      // Pull one frame at a time so a slow consumer controls decode progress.
      while (true) {
        const reply = await worker.request({ type: 'pull' })

        if (reply.type === 'done') {
          return
        }

        if (reply.type !== 'decoded') {
          throw new Error('Unexpected GIF worker decode response')
        }

        onProgress?.({ completedFrames: ++completedFrames })
        signal?.throwIfAborted()
        yield reply.frame
      }
    } finally {
      worker.close()
    }
  }

  return { encodeGifInWorker, writeGifInWorker, decodeGifFramesInWorker }
}
