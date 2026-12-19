import type { GifBytes, GifRgbaPixels } from '../../types/gif'
import type { WorkerConnection, WorkerRequest } from './protocol'

/** Post an owned protocol message, copying only the input view when needed. */
export function postWorkerRequest(
  connection: WorkerConnection,
  request: WorkerRequest,
  transferInput: boolean,
  canTransfer: (buffer: ArrayBuffer) => boolean,
) {
  function postInput(bytes: GifRgbaPixels, replace: (copy: GifBytes) => void) {
    const { buffer, byteOffset, byteLength } = bytes

    if (buffer instanceof ArrayBuffer) {
      if (transferInput && canTransfer(buffer)) {
        try {
          connection.post(request, [buffer])

          return
        } catch (error) {
          // WebAssembly memory can pass the adapter check but still fail
          // transfer with DataCloneError in Node or TypeError in Chrome.
          if (
            !error ||
            typeof error !== 'object' ||
            !('name' in error) ||
            (error.name !== 'DataCloneError' && error.name !== 'TypeError') ||
            buffer.byteLength === 0
          ) {
            throw error
          }
        }
      } else if (
        !transferInput &&
        byteOffset === 0 &&
        byteLength === buffer.byteLength
      ) {
        // Structured cloning already copies the entire buffer.
        connection.post(request, [])

        return
      }
    }

    const copy = new Uint8Array(bytes)

    replace(copy)
    connection.post(request, [copy.buffer])
  }

  if (request.type === 'start-decode') {
    postInput(request.bytes, copy => {
      request.bytes = copy
    })
  } else if (request.type === 'frame') {
    const { frame } = request

    if ('pixels' in frame) {
      postInput(frame.pixels, copy => {
        frame.pixels = copy
      })
    } else {
      postInput(frame.indices, copy => {
        frame.indices = copy
      })
    }
  } else {
    connection.post(request, [])
  }
}
