export { GifEncoder } from './core/encode/GifEncoder'
export { encodeGif } from './core/encode/encodeGif'
export { encodeGifFrameChunks } from './core/encode/encodeGifFrameChunks'
export { writeGif } from './core/encode/writeGif'
export { writeGifHeader, writeGifTrailer } from './core/encode/writeGifBlocks'
export type {
  GifChunkWriter,
  GifEncoderOptions,
  GifFrame,
  GifFrameOptions,
  GifFrameSource,
  GifIndexedFrame,
  GifRgbaFrame,
} from './types/encoder'
export type {
  GifBytes,
  GifDisposal,
  GifDither,
  GifLoop,
  GifRect,
  GifRgbaPixels,
  GifSize,
} from './types/gif'
export type { GifColorOptions, GifPalette } from './types/palette'
