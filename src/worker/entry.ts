import { serveGifWorker } from '../adapters/webGifWorker'
import type { GifWorkerScope } from '../types/worker'

/**
 * Native Web Worker scope that serves GIF jobs as soon as this entry loads
 */
declare const self: GifWorkerScope

serveGifWorker(self)
