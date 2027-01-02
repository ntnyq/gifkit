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
import {
  snapshotEncoderOptions,
  snapshotFrameOptions,
  snapshotPalette,
} from '../encode/encoderOptions'
import { writeGifHeader, writeGifTrailer } from '../encode/writeGifBlocks'
import { abortable, connect } from './connect'
import type { WorkerConnection, WorkerReply } from './protocol'

/** Snapshot frame metadata before the source can reuse its local palette. */
function prepareFrame(frame: GifFrame): GifFrame {
  const options = snapshotFrameOptions(frame)

  if ('pixels' in frame) {
    return {
      ...options,
      pixels: frame.pixels,
    }
  }

  const { indices, rect, palette, transparentIndex, interlaced } = frame

  return {
    ...options,
    indices,
    ...(rect && {
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    }),
    ...(palette && { palette: snapshotPalette(palette) }),
    ...(transparentIndex !== undefined && { transparentIndex }),
    ...(interlaced !== undefined && { interlaced }),
  }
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
    } = options

    signal?.throwIfAborted()
    checkInteger(workerCount, 1, Number.MAX_SAFE_INTEGER, 'workerCount')
    const settings = snapshotEncoderOptions(options)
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
    const idleWorkers: ReturnType<typeof connect>[] = []
    const queue: {
      worker: ReturnType<typeof connect>
      reply: Promise<WorkerReply>
    }[] = []
    const source: GifFrameSource = Array.isArray(frames)
      ? frames.slice()
      : frames
    const input =
      Symbol.asyncIterator in source
        ? source[Symbol.asyncIterator]()
        : source[Symbol.iterator]()
    const nextDelay = createFrameDelay()
    const transferInput = inputOwnership === 'transfer'
    const totalFrames = Array.isArray(source) ? source.length : undefined
    const controller = new AbortController()
    const jobSignal = controller.signal
    let completedFrames = 0
    let done = false
    let headerWritten = output === 'gif'
    let pendingInput: Promise<void> | undefined

    function failJob(error: unknown) {
      controller.abort(error)
    }

    function abortJob() {
      failJob(signal?.reason)
    }

    function startFrame(inputFrame: GifFrame) {
      let worker = idleWorkers.pop()
      const isNewWorker = !worker

      if (!worker) {
        worker = connect(open(createWorker()), jobSignal, canTransfer, failJob)
        workers.push(worker)
      }

      const frame = prepareFrame(inputFrame)

      // Independent workers need delays rounded in playback order on the calling thread.
      if (parallel) {
        frame.delayMs = nextDelay(frame.delayMs) * 10
      }

      const reply = worker.request(
        {
          type: 'frame',
          frame,
          output,
          ...(isNewWorker && { options: settings }),
        },
        transferInput,
      )

      // A frame can fail while the job is waiting for input, the sink, or an earlier worker.
      reply.catch(failJob)
      queue.push({ worker, reply })
    }

    async function readNextFrame() {
      const next = await abortable(jobSignal, () => input.next())

      jobSignal.throwIfAborted()

      if (next.done) {
        done = true
      } else {
        startFrame(next.value)
      }

      pendingInput = undefined
    }

    try {
      signal?.addEventListener('abort', abortJob, { once: true })

      if (signal?.aborted) {
        abortJob()
      }

      while (true) {
        if (!done && !pendingInput && queue.length < limit) {
          pendingInput = readNextFrame()
          pendingInput.catch(failJob)
        }

        const head = queue[0]

        if (!head) {
          if (done) {
            break
          }

          await pendingInput
          continue
        }

        if (!headerWritten) {
          await abortable(jobSignal, () => sink(header))
          headerWritten = true
        }

        // Keep the head in the queue until the sink accepts it. A pending source
        // read can fill one available slot while ordered output continues.
        const { worker, reply } = head
        let response = pendingInput
          ? await Promise.race([reply, pendingInput])
          : await reply

        if (!response) {
          continue
        }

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
        queue.shift()
        idleWorkers.push(worker)
        completedFrames++
        onProgress?.(
          totalFrames === undefined
            ? { completedFrames }
            : { completedFrames, totalFrames },
        )
      }

      if (completedFrames === 0) {
        throw new RangeError('A GIF must contain at least one frame')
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
    } catch (error) {
      failJob(error)

      throw error
    } finally {
      signal?.removeEventListener('abort', abortJob)

      for (const worker of workers) {
        worker.close()
      }

      if (!done) {
        // An async source can still have a pending next() after cancellation.
        try {
          Promise.resolve(input.return?.()).catch(() => {})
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
  ) {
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
    const worker = connect(open(createWorker()), signal, canTransfer)

    try {
      const ready = await worker.request(
        {
          type: 'start-decode',
          bytes: byteView(source),
          options: {
            ...(mode !== undefined && { mode }),
            ...(limits !== undefined && { limits }),
            ...(startFrame !== undefined && { startFrame }),
            ...(endFrameExclusive !== undefined && { endFrameExclusive }),
          },
        },
        inputOwnership === 'transfer',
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

  return {
    encodeGifInWorker,
    writeGifInWorker,
    decodeGifFramesInWorker,
  }
}
