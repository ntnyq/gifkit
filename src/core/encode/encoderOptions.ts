import type { GifEncoderOptions, GifFrameOptions } from '../../types/encoder'
import type { GifPalette } from '../../types/palette'
import { paletteSize, resolveColorOptions } from '../../utils/validation'

/** Retain only public timing and disposal fields, including inherited getters. */
export function snapshotFrameOptions({
  delayMs,
  disposal,
}: GifFrameOptions = {}): GifFrameOptions {
  return {
    ...(delayMs !== undefined && { delayMs }),
    ...(disposal !== undefined && { disposal }),
  }
}

/** Validate the selected RGB range before allocating a private copy. */
export function snapshotPalette({
  colors,
  transparentIndex,
}: GifPalette): GifPalette {
  const palette = {
    colors,
    ...(transparentIndex !== undefined && { transparentIndex }),
  }

  paletteSize(palette)
  palette.colors = new Uint8Array(colors)

  return palette
}

/**
 * Resolves encoder defaults and copies mutable palette and matte data
 * @param options - Settings supplied by the caller
 * @returns Settings that can be retained for the lifetime of an encoding job
 *
 * @example
 *
 * ```typescript
 * const options = snapshotEncoderOptions({ width: 1, height: 1 })
 * console.log(options.loop, options.frameOptimization) // => 'once' 'none'
 * ```
 */
export function snapshotEncoderOptions(
  options: GifEncoderOptions,
): GifEncoderOptions {
  const {
    width,
    height,
    loop = 'once',
    backgroundIndex,
    globalPalette,
    frameOptimization = 'none',
  } = options
  const { maxColors, colorDither, alphaDither, alphaThreshold, matte } =
    resolveColorOptions(options)

  if (
    frameOptimization !== 'none' &&
    frameOptimization !== 'opaque-delta' &&
    frameOptimization !== 'transparent-bounds'
  ) {
    throw new RangeError('Unknown GIF frame optimization')
  }

  return {
    width,
    height,
    loop,
    frameOptimization,
    maxColors,
    colorDither,
    alphaDither,
    alphaThreshold,
    ...(backgroundIndex !== undefined && { backgroundIndex }),
    ...(globalPalette && {
      globalPalette: snapshotPalette(globalPalette),
    }),
    ...(matte && { matte: [...matte] as const }),
  }
}
