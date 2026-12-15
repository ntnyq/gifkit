import { onTestFinished, vi } from 'vitest'

export function createWebWorkerPair() {
  const { port1, port2 } = new MessageChannel()

  port1.start()
  port2.start()

  function close() {
    port1.close()
    port2.close()
  }

  onTestFinished(close)
  const terminate = vi.fn<() => void>(close)
  const worker: Worker = {
    onerror: null,
    onmessage: null,
    onmessageerror: null,
    addEventListener: port1.addEventListener.bind(port1),
    removeEventListener: port1.removeEventListener.bind(port1),
    dispatchEvent: port1.dispatchEvent.bind(port1),
    postMessage: port1.postMessage.bind(port1),
    terminate,
  }

  return {
    scope: port2,
    worker,
    terminate,
  }
}
