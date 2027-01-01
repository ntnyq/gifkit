import type { Scene } from '@/types/studio'

/**
 * Draw a deterministic scene at a given point in its loop.
 * @param scene - Built-in animation name
 * @param phase - Fraction of the loop elapsed
 * @param width - Target width in pixels
 * @returns RGBA frame in a 16 by 9 canvas
 */
export function renderScene(scene: Scene, phase: number, width: number) {
  const canvas = new OffscreenCanvas(320, 180)
  const ctx = canvas.getContext('2d')!
  const angle = phase * Math.PI * 2
  let seed = 32

  function getRandom() {
    seed = (seed * 16807) % 2147483647

    return seed / 2147483647
  }

  function fillRect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
  }

  function fillGradient(y: number, h: number, colors: string[]) {
    const fill = ctx.createLinearGradient(0, y, 0, y + h)

    colors.forEach((color, i) =>
      fill.addColorStop(i / (colors.length - 1), color),
    )
    ctx.fillStyle = fill
    ctx.fillRect(0, y, 320, h)
  }

  if (scene === 'Orbit') {
    fillRect(0, 0, 320, 180, '#171437')

    for (let i = 0; i < 240; i++) {
      fillRect(getRandom() * 320, getRandom() * 180, 1, 1, '#8882c0')
    }

    for (let i = 0; i < 4; i++) {
      const r = 26 + i * 34

      ctx.beginPath()
      ctx.ellipse(160, 90, r, r * 0.54, -0.32, 0, Math.PI * 2)
      ctx.strokeStyle = '#655696'
      ctx.stroke()
      const t = angle * (4 - i) + i

      ctx.fillStyle = ['#ffd663', '#fc7891', '#9a7dff', '#5de0dd'][i]!
      ctx.beginPath()
      ctx.arc(
        160 + r * (0.95 * Math.cos(t) + 0.17 * Math.sin(t)),
        90 + r * (0.51 * Math.sin(t) - 0.315 * Math.cos(t)),
        5 + i,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }

    fillRect(152, 82, 16, 16, '#fff4ca')
  } else if (scene === 'Color Waves') {
    fillGradient(0, 180, ['#201877', '#627ffc', '#95f4ee'])

    for (let i = 0; i < 5; i++) {
      for (let x = 0; x < 320; x++) {
        const y =
          62 +
          i * 25 +
          Math.sin(x / 42 + angle + i) * 20 +
          Math.sin(x / 20 - angle) * 6

        fillRect(
          x,
          y,
          1,
          180,
          ['#66e2df', '#3773e9', '#702ae4', '#f658a5', '#ffae7b'][i]!,
        )
      }
    }
  } else {
    fillGradient(0, 112, [
      '#48248a',
      '#9950c7',
      '#ef72ab',
      '#ff9168',
      '#ffda77',
    ])

    for (let i = 0; i < 85; i++) {
      const x = getRandom() * 320
      const y = getRandom() * 48

      fillRect(x, y, 1, 1, '#ffdfc6')

      if (i % 10 === 0) {
        fillRect(x - 1, y, 3, 1, '#ffe0cc')
        fillRect(x, y - 1, 1, 3, '#ffefd4')
      }
    }

    // Staggered horizontal cloud banks
    for (const [x, y, w] of [
      [5, 37, 66],
      [55, 55, 49],
      [265, 30, 62],
      [242, 53, 46],
      [12, 69, 65],
      [288, 74, 62],
      [110, 65, 29],
    ] as const) {
      const drift = Math.sin(angle + y) * 3

      for (let i = 0; i < 20; i++) {
        const dx = getRandom() * w - w / 2
        const h =
          Math.round((1 - (Math.abs(dx) / w) * 2) * getRandom() * w * 0.22) + 1

        fillRect(
          x + dx + drift,
          y - h,
          5 + getRandom() * 18,
          h,
          y < 45 ? '#ad58b5' : '#fb83a0',
        )
        fillRect(
          x + dx + drift,
          y,
          getRandom() * 22,
          1 + getRandom() * 2,
          '#ffad8c',
        )
      }
    }

    const sunY = 81 + Math.sin(angle) * 2

    for (let y = -29; y <= 29; y++) {
      if (y > 5 && y % 5 === 0) {
        continue
      }

      const r = Math.round(Math.sqrt(29 ** 2 - y * y))

      fillRect(
        160 - r,
        sunY + y,
        2 * r + 1,
        1,
        y < 2 ? '#fff5ad' : y < 14 ? '#ffdf79' : '#ffb967',
      )
    }

    for (let i = 0; i < 5; i++) {
      const x = 84 + i * 11 + 9 * Math.sin(angle)
      const y = 45 + Math.sin(i * 2 + angle) * 5 - i * 2
      const flap = Math.round(Math.sin(angle * 3 + i))

      for (const dir of [-1, 1]) {
        fillRect(x + dir, y, 1, 1, '#482051')
        fillRect(x + dir * 2, y - 1, 1, 1, '#482051')
        fillRect(x + dir * 3, y - 1 + flap, 1, 1, '#482051')
      }

      fillRect(x, y + 1, 1, 1, '#482051')
    }

    function drawRidge(heights: number[], color: string) {
      for (let x = 0; x < 320; x++) {
        const position = (x / 320) * (heights.length - 1)
        const i = Math.floor(position)
        const y =
          heights[i]! +
          (heights[i + 1]! - heights[i]!) * (position - i) +
          getRandom() * 2

        fillRect(x, y, 1, 113 - y, color)
      }
    }

    drawRidge([65, 81, 71, 89, 80, 98, 107, 95, 75, 86, 64, 76, 59], '#cc5485')
    drawRidge([77, 61, 80, 89, 99, 109, 104, 99, 89, 72, 83, 66], '#843e91')
    drawRidge([60, 80, 86, 99, 103, 111, 110, 101, 95, 88, 75], '#502976')
    fillGradient(112, 68, ['#ff9975', '#cd579c', '#7537a0', '#342068'])

    for (let i = 0; i < 650; i++) {
      const y = getRandom() * 68
      const x = getRandom() * 320

      fillRect(
        x + 3 * Math.sin(angle + x),
        112 + y,
        getRandom() * 17,
        1,
        i % 2 ? '#46227655' : '#ffadad66',
      )
    }

    for (let i = 0; i < 160; i++) {
      const y = getRandom() * 65
      const x =
        160 + (getRandom() - 0.5) * (44 + y * 0.7) + Math.sin(angle * 2 + y) * 7
      const w = getRandom() * (18 - y * 0.15)

      fillRect(
        x - w / 2,
        112 + y,
        w,
        1,
        y < 22 ? '#ffe788' : y < 42 ? '#ffac73' : '#fa7791',
      )
    }

    function drawPine(x: number, y: number, h: number, color: string) {
      fillRect(x - 1, y - h, 2, h, color)

      for (let j = 2; j < h * 0.84; j++) {
        const r = Math.floor(
          j * (0.12 + 0.13 * ((j % Math.ceil(h / 6)) / (h / 6))) +
            getRandom() * 1.5,
        )

        fillRect(x - r, y - h + j, 2 * r + 1, 1, color)
      }
    }

    for (const side of [-1, 1]) {
      for (let i = 0; i < 90; i++) {
        const x = side === 1 ? i : 319 - i
        const y = 105 + i * 0.23 + Math.sin(i / 6) * 2

        fillRect(x, y, 1, 23 - i * 0.24, '#341e5d')

        if (i % 3 === 0) {
          drawPine(x, y + 2, (90 - i) * (0.15 + getRandom() * 0.3), '#341e5d')
        }
      }

      for (let i = 0; i < 140; i++) {
        const x = side === 1 ? i : 319 - i
        const y = 136 + i * 0.34 + Math.sin(i / 9) * 3 + getRandom() * 4

        fillRect(x, y, 1, 60, '#19153e')

        if (i % 5 === 0) {
          drawPine(x, y + 4, getRandom() * 16 + 3, '#19153e')
        }
      }

      for (const [x, h] of [
        [2, 67],
        [18, 89],
        [33, 55],
        [45, 71],
        [61, 39],
        [70, 46],
        [93, 25],
      ] as const) {
        drawPine(
          side === 1 ? x : 319 - x,
          154 + x * 0.26,
          h * (side === 1 ? 1 : 0.84 + getRandom() * 0.4),
          '#19153e',
        )
      }
    }
  }

  const target = new OffscreenCanvas(width, (width * 9) / 16)
  const output = target.getContext('2d')!

  output.imageSmoothingEnabled = false
  output.drawImage(canvas, 0, 0, width, target.height)

  return output.getImageData(0, 0, width, target.height)
}
