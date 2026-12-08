export {
  decodeGifFramesInWorker,
  encodeGifInWorker,
  serveGifWorker,
  writeGifInWorker,
} from '../adapters/nodeGifWorker'
export type {
  GifWorkerEncodeOptions,
  GifWorkerOptions,
  GifWorkerProgress,
} from '../types/worker'
