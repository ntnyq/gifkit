import { postWorkerRequest } from './postWorkerRequest'
import type { WorkerConnection, WorkerReply, WorkerRequest } from './protocol'

/**
 * Rejects promptly when an operation's signal is aborted
 * @template T - The resolved operation result
 * @param signal - Optional source of the cancellation reason
 * @param operation - Work to invoke while the signal is active
 * @returns A promise that settles with the operation or the abort reason
 */
export function abortable<T>(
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
 * @param canTransfer - Adapter check for buffers marked non-transferable
 * @param onTransportFailure - Notifies the job of a transport error even between requests
 * @returns Operations to issue requests sequentially and close the worker
 */
export function connect(
  connection: WorkerConnection,
  signal: AbortSignal | undefined,
  canTransfer: (buffer: ArrayBuffer) => boolean,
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
    request(message: WorkerRequest, transferInput = false) {
      return abortable(
        signal,
        () =>
          new Promise<WorkerReply>((resolve, reject) => {
            if (failure) {
              throw failure
            }

            pending = { resolve, reject }

            try {
              postWorkerRequest(connection, message, transferInput, canTransfer)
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
