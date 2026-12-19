import type {
  GifRgbaFrame,
  GifTwoPassEncoderOptions,
} from '../../types/encoder'
import type { GifBytes } from '../../types/gif'
import { joinBytes } from '../../utils/byteView'
import { gifArea } from '../../utils/validation'
import { quantizeGifPalette } from '../palette/quantizeGifPalette'
import { snapshotEncoderOptions } from './encoderOptions'
import { GifFrameEncoder } from './GifFrameEncoder'
import { planHybridPalette } from './planHybridPalette'
import { writeGifHeader, writeGifTrailer } from './writeGifBlocks'

/**
 * Encodes an opaque animation using two reads of a repeatable frame source
 * @param createFrames - Returns the same full-canvas RGBA frames in playback order on both calls
 * @param options - Canvas, playback and palette settings
 * @returns Owned bytes for the complete GIF
 *
 * @example
 *
 * ```typescript
 * import { encodeGifTwoPass } from '@ntnyq/gifkit'
 *
 * const frames = [{ pixels: Uint8Array.of(255, 0, 0, 255), delayMs: 100 }]
 * const gif = encodeGifTwoPass(() => frames, { width: 1, height: 1 })
 * ```
 */
export function encodeGifTwoPass(
  createFrames: () => Iterable<GifRgbaFrame>,
  options: GifTwoPassEncoderOptions,
): GifBytes {
  const { paletteStrategy = 'hybrid' } = options

  if (paletteStrategy !== 'hybrid' && paletteStrategy !== 'shared') {
    throw new RangeError('Unknown GIF palette strategy')
  }

  const settings = snapshotEncoderOptions(options)

  settings.frameOptimization = 'opaque-delta'

  if (settings.globalPalette || settings.backgroundIndex !== undefined) {
    throw new RangeError('Two-pass GIF encoding selects its own global palette')
  }

  const length = gifArea(settings) * 4
  let frameCount = 0

  function* readPixels() {
    for (const { pixels } of createFrames()) {
      if (pixels.length !== length) {
        throw new RangeError(
          'RGBA pixel length does not match the canvas dimensions',
        )
      }

      frameCount++
      yield pixels
    }
  }

  function* readPatches(encoder: GifFrameEncoder) {
    for (const frame of createFrames()) {
      frameCount++
      yield encoder.prepare(frame)
    }
  }

  const analysis =
    paletteStrategy === 'hybrid' ? new GifFrameEncoder(settings) : undefined
  const hybrid = analysis
    ? planHybridPalette(readPatches(analysis), settings.maxColors ?? 256)
    : undefined
  const globalPalette = analysis
    ? hybrid?.palette
    : quantizeGifPalette(readPixels(), settings)

  if (frameCount === 0) {
    throw new RangeError('A GIF must contain at least one frame')
  }

  const outputSettings = globalPalette
    ? { ...settings, globalPalette }
    : settings
  const chunks = [writeGifHeader(outputSettings)]
  // Hybrid quantization stays local. Exact patch remapping happens just before writing.
  const output = analysis ?? new GifFrameEncoder(outputSettings)

  analysis?.reset()
  let encoded = 0

  for (const frame of createFrames()) {
    if (++encoded > frameCount) {
      throw new RangeError('Both GIF passes must produce the same frame count')
    }

    const patch = output.prepare(frame)

    for (const chunk of output.write(hybrid?.remap(patch) ?? patch)) {
      chunks.push(chunk)
    }
  }

  if (encoded !== frameCount) {
    throw new RangeError('Both GIF passes must produce the same frame count')
  }

  return joinBytes([...chunks, writeGifTrailer()])
}
