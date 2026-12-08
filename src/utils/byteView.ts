import type { GifByteSource } from '../types/decoder'
import type { GifBytes } from '../types/gif'

/**
 * Views precisely the source range, including a typed array or `DataView`
 * offset
 *
 * @example
 *   ;```typescript
 *   const data = Uint8Array.of(0, 71, 73, 70, 0)
 *   const bytes = byteView(new DataView(data.buffer, 1, 3))
 *   console.log([...bytes]) // => [71, 73, 70]
 *   ```
 *
 * @param source - GIF buffer or view
 * @returns A byte view that shares the source's backing storage
 */
export function byteView(source: GifByteSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source)
}

/**
 * Concatenates byte chunks with one output allocation
 *
 * @example
 *   ;```typescript
 *   const bytes = joinBytes([Uint8Array.of(71, 73), Uint8Array.of(70)])
 *   console.log([...bytes]) // => [71, 73, 70]
 *   ```
 *
 * @param chunks - GIF byte chunks in output order
 * @returns A contiguous copy, or an empty array when there are no chunks
 */
export function joinBytes(chunks: Iterable<GifBytes>): GifBytes {
  const parts = Array.from(chunks)
  let length = 0

  for (const chunk of parts) {
    length += chunk.length
  }

  const output = new Uint8Array(length)
  let offset = 0

  for (const chunk of parts) {
    output.set(chunk, offset)
    offset += chunk.length
  }

  return output
}
