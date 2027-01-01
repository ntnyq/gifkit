import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { GifEncoder } from '@ntnyq/gifkit'
import { mapGifPalette } from '@ntnyq/gifkit/palette'
import { DOMParser, type Document } from '@xmldom/xmldom'
import sharp from 'sharp'

const SIZE = 240
const INTRO_MS = 1300
const FRAME_MS = 40
const PAUSE_MS = 250
const MOVE_STEPS = 7
const STAGGER_STEPS = 4
const ARC_HEIGHT = 1.2

// Reserve index zero for transparency and give the larger G more shades.
const SHADES = { violet: 72, amber: 18, pink: 19, cyan: 18 }

function createPalette(svg: Document) {
  const colors = [0, 0, 0]

  for (const [id, count] of Object.entries(SHADES)) {
    const stops = svg.getElementById(id)?.getElementsByTagName('stop')

    assert(stops?.length === 2, `Expected two gradient stops for #${id}`)

    const [from, to] = Array.from(stops, stop => {
      const color = stop.getAttribute('stop-color')

      assert(
        color && /^#[\da-f]{6}$/i.test(color),
        `Expected #RRGGBB in #${id}`,
      )

      return Buffer.from(color.slice(1), 'hex')
    })

    for (let i = 0; i < count; i++) {
      for (const [channel, start] of from!.entries()) {
        const end = to![channel]!

        colors.push(Math.round(start + ((end - start) * i) / (count - 1)))
      }
    }
  }

  return {
    colors: Uint8Array.from(colors),
    transparentIndex: 0,
  }
}

function createAnimation(svg: Document, scale: number) {
  const tiles = Array.from(svg.getElementsByTagName('rect'), tile => ({
    tile,
    x: Number(tile.getAttribute('x')),
    y: Number(tile.getAttribute('y')),
  })).toSorted((a, b) => a.y - b.y || a.x - b.x)
  const [first, middle, last] = tiles

  assert(
    tiles.length === 3 && first && middle && last,
    'Expected three logo squares',
  )
  assert(
    first.x === middle.x && middle.y === last.y,
    'Expected an empty top-right corner',
  )

  // Include the outward arc and a small margin for antialiasing in each patch.
  const padding = Math.ceil(ARC_HEIGHT) + 1
  const left = Math.max(0, Math.round((first.x - padding) * scale))
  const bottom = last.y + Number(last.tile.getAttribute('height')) + padding
  const rect = {
    left,
    top: 0,
    width: SIZE - left,
    height: Math.min(SIZE, Math.round(bottom * scale)),
  }
  const corners = [
    [first.x, first.y],
    [last.x, first.y],
    [last.x, last.y],
    [first.x, last.y],
  ] as const
  const stepsPerTurn = MOVE_STEPS + (tiles.length - 1) * STAGGER_STEPS

  function move(frame: number) {
    const turn = Math.floor(frame / stepsPerTurn)
    const step = frame % stepsPerTurn

    for (const [index, { tile }] of tiles.entries()) {
      const corner = (turn + corners.length - index) % corners.length
      const [x1, y1] = corners[corner]!
      const [x2, y2] = corners[(corner + 1) % corners.length]!
      const t = Math.min(
        1,
        Math.max(0, (step - index * STAGGER_STEPS) / MOVE_STEPS),
      )
      const progress = t * t * (3 - 2 * t)
      const arc = Math.sin(Math.PI * progress) * ARC_HEIGHT

      tile.setAttribute(
        'x',
        String(x1 + (x2 - x1) * progress + Math.sign(y2 - y1) * arc),
      )
      tile.setAttribute(
        'y',
        String(y1 + (y2 - y1) * progress - Math.sign(x2 - x1) * arc),
      )
    }

    return frame > 0 && step === 0 ? PAUSE_MS : FRAME_MS
  }

  return {
    move,
    rect,
    frameCount: stepsPerTurn * corners.length,
  }
}

export async function generateLogo() {
  const source = new URL('../playground/public/gifkit.svg', import.meta.url)
  const svg = new DOMParser().parseFromString(
    await readFile(source, 'utf8'),
    'image/svg+xml',
  )
  const viewBox = svg.documentElement
    ?.getAttribute('viewBox')
    ?.split(/\s+/)
    .map(Number)

  assert(
    viewBox && viewBox[2] && viewBox[2] === viewBox[3],
    'Expected a square SVG viewBox',
  )

  const scale = SIZE / viewBox[2]
  const palette = createPalette(svg)
  const { move, rect, frameCount } = createAnimation(svg, scale)
  const encoder = new GifEncoder({
    width: SIZE,
    height: SIZE,
    globalPalette: palette,
    loop: 0,
  })
  const render = () =>
    sharp(Buffer.from(svg.toString()), { density: 72 * scale })
      .ensureAlpha()
      .raw()

  // Keep the full opening frame. Only clear and redraw the top-right grid after it.
  encoder.addFrame(await render().toBuffer(), {
    delayMs: INTRO_MS,
    disposal: 'keep',
  })

  for (let frame = 0; frame < frameCount; frame++) {
    const delayMs = move(frame)

    // oxlint-disable-next-line no-await-in-loop -- Encode each patch before moving the squares again.
    const pixels = await render().extract(rect).toBuffer()

    encoder.addIndexedFrame({
      indices: mapGifPalette(pixels, palette, rect),
      rect,
      delayMs,
      disposal: 'restore-background',
    })
  }

  return encoder.finish()
}

if (import.meta.main) {
  const bytes = await generateLogo()

  await writeFile(new URL('../docs/logo.gif', import.meta.url), bytes)
  console.log(`Wrote docs/logo.gif (${SIZE} × ${SIZE}, ${bytes.length} bytes)`)
}
