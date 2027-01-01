import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { generateLogo } from '../scripts/generateLogo'
import { decodeGifFrame, readGifInfo } from '../src/decode'

it('reproduces the README logo palette, frame timing and clockwise motion', async () => {
  const logo = await readFile(new URL('../docs/logo.gif', import.meta.url))
  const bytes = await generateLogo()
  const info = readGifInfo(bytes)

  expect(info).toEqual(readGifInfo(logo))

  // The empty corner moves from the top right to the bottom right.
  const { left, width, height } = info.frames[1]!.rect
  const start = decodeGifFrame(bytes, 0)
  const next = decodeGifFrame(bytes, 1 + (info.frames.length - 1) / 4)
  const x = left + Math.floor((3 * width) / 4)
  const topAlpha = (Math.floor(height / 4) * info.width + x) * 4 + 3
  const bottomAlpha = (Math.floor((3 * height) / 4) * info.width + x) * 4 + 3

  expect(start.pixels[topAlpha]).toBe(0)
  expect(start.pixels[bottomAlpha]).toBe(255)
  expect(next.pixels[topAlpha]).toBe(255)
  expect(next.pixels[bottomAlpha]).toBe(0)
})
