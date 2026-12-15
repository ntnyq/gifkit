import { GIF_DISPOSALS, GIF_WORD_MAX } from '../../constants/gifFormat'
import type {
  GifByteSource,
  GifDecodeLimits,
  GifExtension,
  GifFrameInfo,
  GifInfo,
} from '../../types/decoder'
import type { GifBytes, GifLoop } from '../../types/gif'
import type { GifPalette } from '../../types/palette'
import { byteView } from '../../utils/byteView'
import { checkInteger, gifArea } from '../../utils/validation'

/**
 * Screen descriptor and global palette before any image or extension blocks are read
 */
type GifScreen = Omit<GifInfo, 'frames' | 'extensions' | 'loop'>

/**
 * Image metadata and the location of its compressed data in the source
 */
interface ParsedImage {
  /**
   * Discriminant for an image descriptor
   */
  kind: 'image'
  /**
   * Image rectangle, timing and rendering flags
   */
  info: GifFrameInfo
  /**
   * Active RGB table, chosen from the local table or the global fallback
   */
  colors: Uint8Array
  /**
   * Byte offset of the first image data sub-block's length field
   */
  dataOffset: number
  /**
   * Minimum LZW code size in bits from the image data header
   */
  minimumSize: number
}

/**
 * Extension block with any recognized animation loop count
 */
interface ParsedExtension extends GifExtension {
  /**
   * Discriminant for an extension block
   */
  kind: 'extension'
  /**
   * Repeat count when this is a recognized animation loop extension
   */
  loop?: GifLoop
}

/**
 * Bounds-checked byte cursor for GIF fields and data sub-blocks
 */
class GifReader {
  offset = 0

  readonly data: Uint8Array

  constructor(data: Uint8Array) {
    this.data = data
  }

  /**
   * Advances the cursor and returns a view into the source bytes
   * @param length - Number of bytes to consume
   * @returns A view of the consumed range
   */
  read(length: number): Uint8Array {
    const end = this.offset + length

    if (end > this.data.length) {
      throw new Error('Truncated GIF block')
    }

    const bytes = this.data.subarray(this.offset, end)

    this.offset = end

    return bytes
  }

  byte(): number {
    if (this.offset >= this.data.length) {
      throw new Error('Unexpected end of GIF')
    }

    return this.data[this.offset++]!
  }

  /**
   * Reads an unsigned 16-bit value in GIF's little-endian byte order
   */
  word(): number {
    const low = this.byte()

    return low | (this.byte() << 8)
  }

  /**
   * Consumes length-prefixed GIF sub-blocks up to their zero-length terminator
   * @param charge - Checks the budget before retaining each payload. Omit to skip payloads.
   * @returns Owned payloads in file order, or an empty array when skipping
   */
  subBlocks(charge?: (length: number) => void): GifBytes[] {
    const blocks: GifBytes[] = []

    for (let length = this.byte(); length !== 0; length = this.byte()) {
      if (charge) {
        charge(length)
        blocks.push(new Uint8Array(this.read(length)))
      } else {
        this.offset += length

        if (this.offset > this.data.length) {
          throw new Error('Truncated GIF sub-block')
        }
      }
    }

    return blocks
  }
}

/**
 * Reads a short GIF signature or application identifier
 * @param bytes - Identifier bytes
 * @returns ASCII text for comparison with known identifiers
 */
function ascii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes)
}

/**
 * Parses the logical screen and prepares a single-pass iterator over subsequent blocks
 * @param source - GIF bytes kept readable throughout iteration
 * @param limits - Optional resource limits for the screen, images and retained extensions
 * @param retainExtensions - Whether to copy and yield extension payloads. Defaults to false.
 * @returns The screen, a view of the source and an iterator positioned at the first block
 *
 * @example
 *
 * ```typescript
 * const bytes = Uint8Array.of(
 *   71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 0x80, 0, 0, // Header and screen
 *   0, 0, 0, 255, 255, 255, // Global palette
 *   0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, // Image descriptor
 *   2, 2, 0x44, 0x01, 0, 0x3b, // Image data and trailer
 * )
 * const { screen, blocks } = openGif(bytes)
 * console.log(screen.width, blocks.next().value?.kind) // => 1 'image'
 * ```
 */
export function openGif(
  source: GifByteSource,
  limits?: GifDecodeLimits,
  retainExtensions = false,
) {
  for (const [name, value] of Object.entries(limits ?? {})) {
    checkInteger(value, 0, Number.MAX_SAFE_INTEGER, name)
  }

  const data = byteView(source)
  const reader = new GifReader(data)
  const header = ascii(reader.read(6))

  if (header !== 'GIF87a' && header !== 'GIF89a') {
    throw new Error('Invalid GIF signature')
  }

  const width = reader.word()
  const height = reader.word()
  const area = gifArea({ width, height })

  if (area > (limits?.maxCanvasPixels ?? Infinity)) {
    throw new RangeError('GIF exceeds maxCanvasPixels')
  }

  const flags = reader.byte()
  const background = reader.byte()

  reader.byte() // Pixel aspect ratio
  // The low three bits store the base-2 table size minus one. Each entry uses three bytes.
  const globalPalette: GifPalette | undefined =
    flags & 0x80
      ? { colors: new Uint8Array(reader.read(3 << ((flags & 7) + 1))) }
      : undefined
  const backgroundIndex =
    globalPalette && background * 3 < globalPalette.colors.length
      ? background
      : undefined
  const screen: GifScreen = {
    version: header === 'GIF87a' ? '87a' : '89a',
    width,
    height,
    ...(globalPalette && { globalPalette }),
    ...(backgroundIndex !== undefined && { backgroundIndex }),
  }

  function* blocks(): Generator<ParsedImage | ParsedExtension, void> {
    let index = 0
    let extensionBytes = 0
    let extensionBlocks = 0
    let control:
      | Pick<GifFrameInfo, 'delayMs' | 'disposal' | 'transparentIndex'>
      | undefined

    function chargeExtensionBlock(length: number) {
      if (++extensionBlocks > (limits?.maxExtensionBlocks ?? Infinity)) {
        throw new RangeError('GIF exceeds maxExtensionBlocks')
      }

      extensionBytes += length

      if (extensionBytes > (limits?.maxExtensionBytes ?? Infinity)) {
        throw new RangeError('GIF exceeds maxExtensionBytes')
      }
    }

    while (true) {
      const marker = reader.byte()

      if (marker === 0x3b) {
        return
      }

      if (marker === 0x21) {
        const label = reader.byte()
        let payload: GifBytes[]

        if (retainExtensions) {
          chargeExtensionBlock(0)
        }

        if (label === 0xf9) {
          // The graphic control extension has a fixed four-byte payload.
          if (reader.byte() !== 4) {
            throw new Error('Invalid GIF graphic control extension')
          }

          const block = reader.read(4)
          const packed = block[0]!

          control = {
            delayMs: (block[1]! | (block[2]! << 8)) * 10,
            disposal: GIF_DISPOSALS[(packed >>> 2) & 7] ?? 'unspecified',
            ...(packed & 1 && { transparentIndex: block[3]! }),
          }

          if (reader.byte() !== 0) {
            throw new Error('Invalid GIF graphic control terminator')
          }

          if (retainExtensions) {
            chargeExtensionBlock(block.length)
          }

          payload = retainExtensions ? [new Uint8Array(block)] : []
        } else {
          payload = reader.subBlocks(
            retainExtensions ? chargeExtensionBlock : undefined,
          )

          // Plain text is a rendering block, so it consumes a pending graphic control extension.
          if (label === 0x01) {
            control = undefined
          }
        }

        if (retainExtensions) {
          // Loop applications use an 11-byte ID and a three-byte sub-block with code 1.
          const application =
            label === 0xff && payload[0]?.length === 11 ? ascii(payload[0]) : ''
          const loops = payload[1]
          const loop =
            (application === 'NETSCAPE2.0' || application === 'ANIMEXTS1.0') &&
            loops?.length === 3 &&
            loops[0] === 1
              ? loops[1]! | (loops[2]! << 8)
              : undefined

          yield {
            kind: 'extension',
            label,
            beforeFrame: index,
            blocks: payload,
            ...(loop !== undefined && { loop }),
          }
        }

        continue
      }

      if (marker !== 0x2c) {
        throw new Error(`Unknown GIF block: 0x${marker.toString(16)}`)
      }

      if (index >= (limits?.maxFrames ?? Infinity)) {
        throw new RangeError('GIF exceeds maxFrames')
      }

      const rect = {
        left: reader.word(),
        top: reader.word(),
        width: reader.word(),
        height: reader.word(),
      }

      gifArea(rect)
      // Accept images that extend beyond the logical screen and clip them while drawing.
      // With zero-based coordinates, the exclusive edge can be one past the largest GIF word.
      checkInteger(
        rect.left + rect.width,
        1,
        GIF_WORD_MAX + 1,
        'frame right edge',
      )
      checkInteger(
        rect.top + rect.height,
        1,
        GIF_WORD_MAX + 1,
        'frame bottom edge',
      )
      const packed = reader.byte()
      const colors =
        packed & 0x80
          ? reader.read(3 << ((packed & 7) + 1))
          : globalPalette?.colors

      if (!colors) {
        throw new Error('GIF image has no color table')
      }

      const minimumSize = reader.byte()
      const dataOffset = reader.offset

      // Skip compressed image data here. The decoder can read it later at dataOffset.
      reader.subBlocks()
      const info: GifFrameInfo = {
        index: index++,
        rect,
        interlaced: Boolean(packed & 0x40),
        ...(control ?? { delayMs: 0, disposal: 'unspecified' }),
      }

      control = undefined
      yield { kind: 'image', info, colors, minimumSize, dataOffset }
    }
  }

  return {
    screen,
    data,
    blocks: blocks(),
  }
}

/**
 * Reads GIF screen, frame, loop and extension metadata without decompressing images
 * @param source - GIF buffer or a view of the GIF's byte range
 * @param limits - Optional limits on canvas area, parsed images and retained extensions
 * @returns Metadata in file order, with owned copies of retained extension payloads
 *
 * @example
 *
 * ```typescript
 * import { encodeGif } from '@ntnyq/gifkit'
 * import { readGifInfo } from '@ntnyq/gifkit/decode'
 *
 * const bytes = encodeGif(
 *   [{ pixels: Uint8Array.of(255, 0, 0, 255) }],
 *   { width: 1, height: 1 },
 * )
 * const info = readGifInfo(bytes)
 * console.log(info.width, info.height, info.frames.length) // => 1 1 1
 * ```
 */
export function readGifInfo(
  source: GifByteSource,
  limits?: GifDecodeLimits,
): GifInfo {
  const { screen, blocks } = openGif(source, limits, true)
  const info: GifInfo = { ...screen, loop: 'once', frames: [], extensions: [] }

  for (const block of blocks) {
    if (block.kind === 'image') {
      info.frames.push(block.info)
    } else {
      const { label, beforeFrame, blocks: payload, loop } = block

      info.extensions.push({ label, beforeFrame, blocks: payload })

      if (loop !== undefined) {
        info.loop = loop
      }
    }
  }

  return info
}
