import { GIF_DISPOSALS, GIF_INTERLACE_PASSES } from '../../constants/gifFormat'
import type { GifEncoderOptions, GifFrame } from '../../types/encoder'
import type { GifBytes, GifDisposal, GifRect } from '../../types/gif'
import type { GifPalette } from '../../types/palette'
import { createFrameDelay } from '../../utils/frameDelay'
import {
  checkGifRect,
  checkInteger,
  gifArea,
  paletteSize,
  resolveColorOptions,
} from '../../utils/validation'
import { createLzwEncoder } from '../lzw/encodeLzw'
import { createPaletteMapper } from '../palette/mapGifPalette'
import { createPaletteQuantizer } from '../palette/quantizeGifPalette'
import {
  findChangedRect,
  findVisibleRect,
  maskUnchangedPixels,
} from './findChangedRect'
import { tableBits, writeImageHeader } from './writeGifBlocks'

interface PreparedGifFrame {
  indices: Uint8Array
  rect: GifRect
  palette: GifPalette
  hasLocalPalette: boolean
  delay: number
  disposal: GifDisposal
  interlaced: boolean
  transparentIndex: number | undefined
  deltaData: GifBytes[] | undefined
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
      globalPalette: {
        colors: new Uint8Array(globalPalette.colors),
        ...(globalPalette.transparentIndex !== undefined && {
          transparentIndex: globalPalette.transparentIndex,
        }),
      },
    }),
    ...(matte && { matte: [...matte] as const }),
  }
}

/**
 * Encodes frames against one logical screen and retains only reusable work buffers
 */
export class GifFrameEncoder {
  private readonly options: GifEncoderOptions
  private readonly area
  private readonly settings
  private readonly fullRect
  private readonly lzw = createLzwEncoder()
  private quantize?: ReturnType<typeof createPaletteQuantizer>
  private map?: ReturnType<typeof createPaletteMapper>
  private mapped?: GifBytes
  private masked?: GifBytes
  private region?: GifBytes
  private previous?: Uint32Array
  private usedDeltaIndices?: Uint8Array
  private isFirstFrame = true
  private nextDelay = createFrameDelay()

  /**
   * Prepares frame encoding for a single logical canvas
   * @param options - Stable settings for this encoding session
   */
  constructor(options: GifEncoderOptions) {
    this.options = options
    this.area = gifArea(options)
    this.settings = resolveColorOptions(options)
    this.fullRect = {
      left: 0,
      top: 0,
      width: options.width,
      height: options.height,
    }
  }

  /**
   * Clears frame history and cumulative delay rounding for a new animation
   *
   * @example
   *
   * ```typescript
   * const encoder = new GifFrameEncoder({ width: 1, height: 1 })
   * const frame = { pixels: Uint8Array.of(255, 0, 0, 255) }
   * const first = [...encoder.encode(frame)]
   * encoder.reset()
   * const next = [...encoder.encode(frame)]
   * console.log(first[0]?.[0], next[0]?.[0]) // => 33 33
   * ```
   */
  reset(): void {
    this.isFirstFrame = true
    this.nextDelay = createFrameDelay()
  }

  /**
   * Encodes one frame. Consume its generator fully before submitting another frame.
   * @param frame - RGBA or indexed input in ordinary row order
   * @yields Owned image header and LZW data chunks in file order
   *
   * @example
   *
   * ```typescript
   * const encoder = new GifFrameEncoder({ width: 1, height: 1 })
   * const chunks = [...encoder.encode({ pixels: Uint8Array.of(255, 0, 0, 255) })]
   * console.log(chunks[0]?.[0]) // => 33 (extension introducer)
   * ```
   */
  *encode(frame: GifFrame): Generator<GifBytes, void> {
    yield* this.write(this.prepare(frame))
  }

  /**
   * Prepares the indexed image. Its scratch buffers are valid until the next frame.
   */
  prepare(frame: GifFrame): PreparedGifFrame {
    const { globalPalette, frameOptimization } = this.options
    const delta = frameOptimization === 'opaque-delta'
    const cropTransparency = frameOptimization === 'transparent-bounds'
    const disposal =
      frame.disposal ??
      ('pixels' in frame && !delta ? 'restore-background' : 'keep')

    if (!GIF_DISPOSALS.includes(disposal)) {
      throw new RangeError('Unknown GIF disposal method')
    }

    if (
      cropTransparency &&
      (!('pixels' in frame) || disposal !== 'restore-background')
    ) {
      throw new RangeError(
        'transparent-bounds requires RGBA frames with restore-background disposal',
      )
    }

    if (
      delta &&
      (!('pixels' in frame) ||
        (disposal !== 'keep' && disposal !== 'unspecified'))
    ) {
      throw new RangeError(
        'opaque-delta requires opaque RGBA frames with keep disposal',
      )
    }

    let palette: GifPalette
    let rect = this.fullRect
    let indices: Uint8Array
    let transparentIndex: number | undefined
    let hasLocalPalette: boolean
    let interlaced = false

    if ('pixels' in frame) {
      if (frame.pixels.length !== this.area * 4) {
        throw new RangeError(
          'RGBA pixel length does not match the canvas dimensions',
        )
      }

      if (delta) {
        for (let index = 3; index < frame.pixels.length; index += 4) {
          if (frame.pixels[index] !== 255) {
            throw new RangeError('opaque-delta requires fully opaque pixels')
          }
        }
      }

      palette =
        globalPalette ??
        (this.quantize ??= createPaletteQuantizer())(
          frame.pixels,
          this.settings,
        )
      const map = (this.map ??= createPaletteMapper())
      const mapped = (this.mapped ??= new Uint8Array(this.area))

      map(frame.pixels, palette, this.fullRect, this.settings, mapped)
      indices = mapped
      hasLocalPalette = globalPalette === undefined
      // Delta mode sets transparency only after identifying pixels to skip.
      transparentIndex = delta ? undefined : palette.transparentIndex
    } else {
      if (!frame.palette && !globalPalette) {
        throw new RangeError(
          'Indexed GIF frames require a local or global palette',
        )
      }

      palette = frame.palette ?? globalPalette!
      const size = paletteSize(palette)

      rect = frame.rect ?? this.fullRect
      checkGifRect(rect, this.fullRect)

      if (frame.indices.length !== rect.width * rect.height) {
        throw new RangeError('Index length does not match the frame dimensions')
      }

      for (const index of frame.indices) {
        if (index >= size) {
          throw new RangeError('GIF frame index is outside its color table')
        }
      }

      transparentIndex = frame.transparentIndex ?? palette.transparentIndex

      if (transparentIndex !== undefined) {
        checkInteger(transparentIndex, 0, size - 1, 'transparentIndex')
      }

      indices = frame.indices
      hasLocalPalette = frame.palette !== undefined
      interlaced = frame.interlaced ?? false
    }

    const delay = this.nextDelay(frame.delayMs)

    if (delta) {
      // Compare displayed RGB values because successive local palettes can use different indices.
      const previous = (this.previous ??= new Uint32Array(this.area))
      const used = (this.usedDeltaIndices ??= new Uint8Array(256))
      const changed = findChangedRect(
        palette.colors,
        indices,
        previous,
        used,
        this.fullRect,
        this.isFirstFrame,
      )

      rect = changed.rect

      if (changed.hasUnchangedPixels) {
        // An unused entry, including table padding, is safe to mark transparent for this frame.
        const entry = palette.transparentIndex ?? used.indexOf(0)

        if (entry >= 0 && entry < 1 << tableBits(palette)) {
          transparentIndex = entry
        }
      }
    } else if (cropTransparency && transparentIndex !== undefined) {
      rect = findVisibleRect(indices, transparentIndex, this.fullRect)
    }

    if (
      (delta || cropTransparency) &&
      (rect.width !== this.fullRect.width ||
        rect.height !== this.fullRect.height)
    ) {
      const length = rect.width * rect.height

      if (!this.region || this.region.length < length) {
        this.region = new Uint8Array(length)
      }

      const region = this.region.subarray(0, length)
      const stride = this.fullRect.width

      for (let row = 0; row < rect.height; row++) {
        const start = (rect.top + row) * stride + rect.left

        region.set(
          indices.subarray(start, start + rect.width),
          row * rect.width,
        )
      }

      indices = region
    } else if (interlaced) {
      if (!this.region || this.region.length < indices.length) {
        this.region = new Uint8Array(indices.length)
      }

      let offset = 0

      for (const [start, step] of GIF_INTERLACE_PASSES) {
        for (let row = start; row < rect.height; row += step) {
          this.region.set(
            indices.subarray(row * rect.width, (row + 1) * rect.width),
            offset,
          )
          offset += rect.width
        }
      }

      indices = this.region.subarray(0, indices.length)
    }

    this.isFirstFrame = false

    let deltaData: GifBytes[] | undefined

    if (delta && transparentIndex !== undefined) {
      const minimumSize = Math.max(2, tableBits(palette))

      if (!this.masked || this.masked.length < indices.length) {
        this.masked = new Uint8Array(indices.length)
      }

      const masked = this.masked.subarray(0, indices.length)

      maskUnchangedPixels(
        indices,
        this.previous!,
        rect,
        this.fullRect.width,
        transparentIndex,
        masked,
      )
      const chunks = [...this.lzw.encode(masked, minimumSize)]
      const size = chunks.reduce((length, chunk) => length + chunk.length, 0)

      // Keep the mask on ties. Only write an opaque alternative if it wins.
      if (this.lzw.fits(indices, minimumSize, size - 1)) {
        transparentIndex = undefined
      } else {
        deltaData = chunks
        indices = masked
      }
    }

    return {
      indices,
      rect,
      palette,
      hasLocalPalette,
      delay,
      disposal,
      interlaced,
      transparentIndex,
      deltaData,
    }
  }

  /**
   * Writes an indexed image prepared by this encoder
   * @yields Owned image header and LZW data chunks in file order
   */
  *write({
    indices,
    rect,
    palette,
    hasLocalPalette,
    delay,
    disposal,
    interlaced,
    transparentIndex,
    deltaData,
  }: PreparedGifFrame): Generator<GifBytes, void> {
    const header = writeImageHeader(
      rect,
      palette,
      hasLocalPalette,
      delay,
      disposal,
      interlaced,
      transparentIndex,
    )
    const minimumSize = header[header.length - 1]!

    yield header
    yield* deltaData ?? this.lzw.encode(indices, minimumSize)
  }
}
