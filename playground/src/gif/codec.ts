import { encodeGif, type GifEncoderOptions } from '@ntnyq/gifkit'
import { readGifInfo, decodeGifFrames } from '@ntnyq/gifkit/decode'
import { quantizeGifPalette } from '@ntnyq/gifkit/palette'
import { DITHERS, GIF_LIMITS } from '@/config/studio'
import type { EncoderRequest } from '@/types/studio'
import { getAlphaOptions, feather, flatten } from './alpha'
import { comparePalettes, compareDisposals } from './compare'
import { renderScene } from './scenes'

/**
 * Convert packed RGB triplets to CSS color values.
 * @param colors - Packed RGB palette
 * @returns Hex colors in palette order
 */
function formatPalette(colors?: Uint8Array) {
  const palette: string[] = []

  if (colors) {
    for (let i = 0; i < colors.length; i += 3) {
      palette.push(
        '#' +
          Array.from(colors.slice(i, i + 3), byte =>
            byte.toString(16).padStart(2, '0'),
          ).join(''),
      )
    }
  }

  return palette
}

/**
 * Decode an animation within the playground memory budget.
 * @param bytes - GIF file contents
 * @returns Encoded bytes, metadata and composited frames
 */
export function inspectGif(bytes: Uint8Array<ArrayBuffer>) {
  const limits = GIF_LIMITS
  const info = readGifInfo(bytes, limits)

  if (
    !info.frames.length ||
    info.width * info.height * info.frames.length > limits.maxDecodedPixels
  ) {
    throw new Error('error.gif')
  }

  const frames = Array.from(decodeGifFrames(bytes, { limits }))

  return {
    bytes,
    info,
    frames,
  }
}

/**
 * Process one playground job using the selected encoder settings.
 * @param request - Source, encoder settings and example capabilities
 * @returns Preview frames and download data
 */
export function runJob(request: EncoderRequest) {
  const { job, capabilities } = request

  if (job.file) {
    const gif = inspectGif(new Uint8Array(job.file))

    return {
      ...gif,
      originals: [],
      variants: [],
      comparisons: [],
      palette: formatPalette(gif.info.globalPalette?.colors),
      elapsed: 0,
      baseline: 0,
      options: null,
    }
  }

  const { width, fps, scene, colors } = job
  const { isStill, comparison } = capabilities
  const isAlphaLab = capabilities.image === 'alpha'
  const originals =
    job.clip?.images ??
    (job.image
      ? [isAlphaLab ? job.image : flatten(job.image)]
      : Array.from({ length: isStill ? 1 : fps * 2 }, (_, i) => {
          const image = renderScene(scene, i / (fps * 2), width)

          return isAlphaLab ? feather(image) : image
        }))
  const durationMs = job.clip?.durationMs ?? (isStill ? 1000 / fps : 2000)
  // Round timestamps, so centisecond delays add up to the requested duration.
  const getTime = (i: number) =>
    Math.round((i * durationMs) / originals.length / 10) * 10
  const input = originals.map((image, i) => ({
    pixels: image.data,
    delayMs: job.clip?.delays?.[i] ?? getTime(i + 1) - getTime(i),
  }))
  const options: GifEncoderOptions = {
    width: originals[0]!.width,
    height: originals[0]!.height,
    maxColors: colors,
    colorDither: job.dither,
    loop: job.loop ? (job.clip?.cycles ?? 0) : 'once',
    frameOptimization: job.optimize ? 'opaque-delta' : 'none',
  }

  if (isAlphaLab) {
    Object.assign(
      options,
      getAlphaOptions(
        job.threshold ?? 128,
        job.alphaDither ?? 'none',
        job.matte ?? '#ffffff',
        job.raw ?? false,
      ),
    )
  }

  if (capabilities.usesGlobalPalette) {
    const palette = job.palette.length
      ? {
          colors: Uint8Array.from(
            job.palette.flatMap(hex =>
              hex
                .slice(1)
                .match(/../g)!
                .map(pair => Number.parseInt(pair, 16)),
            ),
          ),
        }
      : quantizeGifPalette(
          input.map(frame => frame.pixels),
          options,
        )

    options.globalPalette = palette
  }

  const comparisons =
    comparison === 'palette'
      ? comparePalettes(input, options)
      : comparison === 'disposal'
        ? compareDisposals(input, options)
        : []
  const start = performance.now()
  const bytes = comparisons[0]?.bytes ?? encodeGif(input, options)
  const elapsed = comparisons[0]?.elapsed ?? performance.now() - start
  const baseline = capabilities.isOptimizer
    ? encodeGif(input, { ...options, frameOptimization: 'none' }).length
    : 0
  const variants =
    capabilities.image === 'dither'
      ? DITHERS.map(
          colorDither =>
            inspectGif(encodeGif(input, { ...options, colorDither })).frames[0],
        )
      : []

  return {
    ...(comparisons[0] ?? inspectGif(bytes)),
    comparisons,
    originals,
    variants,
    palette: formatPalette(options.globalPalette?.colors),
    elapsed,
    baseline,
    options,
  }
}
