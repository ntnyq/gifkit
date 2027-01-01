import {
  encodeGif,
  encodeGifTwoPass,
  type GifFrame,
  type GifEncoderOptions,
  type GifRgbaFrame,
  type GifIndexedFrame,
} from '@ntnyq/gifkit'
import { decodeGifFrames, readGifInfo } from '@ntnyq/gifkit/decode'
import { quantizeGifPalette } from '@ntnyq/gifkit/palette'
import { DISPOSALS, STRATEGIES } from '@/config/studio'

/**
 * Measure encoding time separately from decoding.
 * @param encode - Encoder invocation
 * @returns GIF bytes, timing and decoded frames
 */
function measure(encode: () => Uint8Array<ArrayBuffer>) {
  const start = performance.now()
  const bytes = encode()
  const elapsed = performance.now() - start

  return {
    bytes,
    elapsed,
    frames: Array.from(decodeGifFrames(bytes)),
    info: readGifInfo(bytes),
  }
}

/**
 * Compare color fidelity and temporal stability across palette strategies.
 * @param input - Source frames in playback order
 * @param options - Shared GIF settings
 * @returns Decoded previews and per-channel error metrics
 */
export function comparePalettes(
  input: GifRgbaFrame[],
  options: GifEncoderOptions,
) {
  return STRATEGIES.map(strategy => {
    const output = measure(() => {
      if (strategy === 'local') {
        return encodeGif(input, options)
      }

      if (strategy === 'global') {
        const globalPalette = quantizeGifPalette(
          input.map(frame => frame.pixels),
          options,
        )

        return encodeGif(input, { ...options, globalPalette })
      }

      return encodeGifTwoPass(() => input, {
        ...options,
        paletteStrategy: strategy,
      })
    })
    let errorSum = 0
    let driftSum = 0
    let stableChannels = 0

    output.frames.forEach(({ pixels }, i) => {
      const source = input[i]!.pixels
      const prevInput = input[i - 1]?.pixels
      const prevOutput = output.frames[i - 1]?.pixels

      for (let k = 0; k < pixels.length; k += 4) {
        const isUnchanged =
          prevInput &&
          prevInput[k] === source[k] &&
          prevInput[k + 1] === source[k + 1] &&
          prevInput[k + 2] === source[k + 2]

        for (let j = k; j < k + 3; j++) {
          errorSum += Math.abs(pixels[j]! - source[j]!)

          if (isUnchanged && prevOutput) {
            driftSum += Math.abs(prevOutput[j]! - pixels[j]!)
            stableChannels++
          }
        }
      }
    })

    return {
      bytes: output.bytes,
      info: output.info,
      frames: output.frames,
      elapsed: output.elapsed,
      key: 'strategy.' + strategy,
      mae: errorSum / (options.width * options.height * input.length * 3),
      drift: stableChannels ? driftSum / stableChannels : null,
      after: [],
    }
  })
}

/**
 * Encode the same moving patch using each disposal method.
 * @param input - Source frames in playback order
 * @param options - Shared GIF settings
 * @returns Displayed and post-disposal canvases
 */
export function compareDisposals(
  input: GifRgbaFrame[],
  options: GifEncoderOptions,
) {
  const { width, height } = options
  const side = Math.max(8, Math.round(width / 9))
  const palette = {
    colors: Uint8Array.of(0, 0, 0, 255, 178, 30, 255, 250, 184, 95, 32, 115),
    transparentIndex: 0,
  }
  const indices = Uint8Array.from({ length: side * side }, (_, i) => {
    const x = (i % side) - side / 2
    const y = Math.floor(i / side) - side / 2
    const r = Math.hypot(x, y)

    return r > side * 0.49
      ? 0
      : r > side * 0.4
        ? 3
        : Math.hypot(x + side * 0.13, y + side * 0.13) < side * 0.13
          ? 2
          : 1
  })
  // An invisible pixel captures the composited canvas immediately after disposal.
  const probe: GifIndexedFrame = {
    indices: Uint8Array.of(0),
    palette,
    rect: { left: 0, top: 0, width: 1, height: 1 },
    disposal: 'keep',
  }

  return DISPOSALS.map(disposal => {
    const frames: GifFrame[] = input.map((frame, i) => {
      if (!i) {
        return {
          pixels: frame.pixels,
          delayMs: frame.delayMs!,
          disposal: 'keep',
        }
      }

      const t = (i - 1) / Math.max(1, input.length - 2)

      return {
        indices,
        palette,
        rect: {
          left: Math.round((width - side) * t),
          top: Math.round(
            (height - side) * (0.56 + 0.26 * Math.cos(3 * Math.PI * t)),
          ),
          width: side,
          height: side,
        },
        disposal,
        delayMs: frame.delayMs!,
      }
    })
    const output = measure(() => encodeGif(frames, options))
    const probes = encodeGif(
      frames.flatMap(frame => [frame, probe]),
      options,
    )
    const after = Array.from(decodeGifFrames(probes)).filter(
      (_, i) => i % 2 === 1,
    )

    return {
      bytes: output.bytes,
      info: output.info,
      frames: output.frames,
      elapsed: output.elapsed,
      key: 'disposal.' + disposal,
      mae: 0,
      drift: null,
      after,
    }
  })
}
