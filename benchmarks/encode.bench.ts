/* oxlint-disable eslint/no-await-in-loop -- Finish each FFmpeg check before decoding the next output. */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import { openGif } from '../src/core/decode/readGifInfo'
import type { GifLoop } from '../src/types/gif'
import { compareRgba, gifInput, readRgba } from '../tests/upstream/ffmpeg'
import { encodeSample } from './encode-sample'
import type { EncodeSample, Library } from './encode-sample'

const baselineDir = process.env['GIFKIT_BENCH_BASELINES']
const sample = process.env['GIFKIT_BENCH_RGBA']
const libraries: Library[] = ['gifkit', 'gifenc', 'modern-gif']

if (process.env['GIFKIT_BENCH_OPAQUE_DELTA'] === '1') {
  libraries.push('gifkit-delta')
}

if (process.env['GIFKIT_BENCH_TWO_PASS'] === '1') {
  libraries.push('gifkit-hybrid', 'gifkit-shared')
}

const program = fileURLToPath(new URL('./encode-sample.ts', import.meta.url))

async function measureQuality(
  output: string,
  { file, width, height }: EncodeSample,
) {
  const rawInput = [
    '-f',
    'rawvideo',
    '-pixel_format',
    'rgba',
    '-video_size',
    `${width}x${height}`,
  ]
  const source = readRgba(file, width, height, rawInput)
  let error = 0
  let opaquePixels = 0
  let frames = 0

  try {
    for await (const pixels of readRgba(output, width, height, gifInput)) {
      const reference = await source.next()

      assert.ok(!reference.done)
      const difference = compareRgba(reference.value, pixels)

      assert.equal(difference.alphaMismatches, 0)
      error += difference.squaredError
      opaquePixels += difference.opaque
      frames++
    }

    assert.equal((await source.next()).done, true)
  } finally {
    await source.return()
  }

  const { screen, data, blocks } = openGif(
    await readFile(output),
    undefined,
    true,
  )

  assert.deepEqual([screen.width, screen.height], [width, height])

  const globalColors = screen.globalPalette?.colors
  let paletteBytes = globalColors?.length ?? 0
  let lzwBytes = 0
  let imagePixels = 0
  let imageCount = 0
  let loop: GifLoop = 'once'

  for (const block of blocks) {
    if (block.kind === 'extension') {
      loop = block.loop ?? loop
      continue
    }

    assert.equal(block.info.delayMs, 80)
    imageCount++
    imagePixels += block.info.rect.width * block.info.rect.height

    if (block.colors !== globalColors) {
      paletteBytes += block.colors.length
    }

    // Count compressed payload only. Sub-block length bytes and terminators are framing overhead.
    let offset = block.dataOffset

    for (let length = data[offset++]!; length !== 0; length = data[offset++]!) {
      lzwBytes += length
      offset += length
    }
  }

  assert.equal(imageCount, frames)
  assert.equal(loop, 0)

  const psnr = 10 * Math.log10((255 ** 2 * opaquePixels * 3) / error)

  return {
    bytes: data.length,
    paletteBytes,
    lzwBytes,
    canvasPct: Number(
      ((100 * imagePixels) / (frames * width * height)).toFixed(2),
    ),
    psnr: psnr.toFixed(2),
  }
}

for (const workers of [0, 1] as const) {
  const testName =
    workers === 0 ? 'Encode on the main thread' : 'Encode with one worker'

  test.skipIf(!baselineDir && !sample)(
    testName,
    { timeout: 0 },
    async ({ bench }) => {
      const width = Number(process.env['GIFKIT_BENCH_WIDTH'])
      const height = Number(process.env['GIFKIT_BENCH_HEIGHT'])
      const iterations = Number(process.env['GIFKIT_BENCH_RUNS'] ?? '3')
      const sharedColors = Number(
        process.env['GIFKIT_BENCH_SHARED_COLORS'] ?? '255',
      )

      assert.ok(
        baselineDir &&
          sample &&
          [width, height, iterations].every(
            value => Number.isSafeInteger(value) && value > 0,
          ),
        'Set GIFKIT_BENCH_BASELINES, GIFKIT_BENCH_RGBA, GIFKIT_BENCH_WIDTH, and GIFKIT_BENCH_HEIGHT. GIFKIT_BENCH_RUNS must be a positive integer.',
      )
      assert.ok(
        !libraries.includes('gifkit-shared') ||
          (Number.isInteger(sharedColors) &&
            sharedColors >= 2 &&
            sharedColors <= 256),
        'GIFKIT_BENCH_SHARED_COLORS must be an integer from 2 to 256.',
      )

      const samples = libraries.map(library => ({
        library,
        file: resolve(sample),
        width,
        height,
        workers,
        baselinePath: resolve(baselineDir),
        sharedColors,
      }))
      const encoders = samples.map(config =>
        bench(config.library, async () => {
          await encodeSample(config)
        }),
      )

      await bench.compare(...encoders, { iterations, time: 0, warmup: false })

      const scratch = await mkdtemp(join(tmpdir(), 'gifkit-bench-'))

      try {
        const results = []

        for (const config of samples) {
          const output = join(scratch, `${config.library}.gif`)
          // Peak RSS belongs to the process, so each encoder gets a fresh process.
          const peakMiB = Number(
            execFileSync(
              process.execPath,
              [program, output, JSON.stringify(config)],
              { encoding: 'utf8' },
            ),
          )

          results.push({
            library: config.library,
            peakMiB: Number(peakMiB.toFixed(1)),
            ...(await measureQuality(output, config)),
          })
        }

        console.log(testName)
        console.table(results)
      } finally {
        await rm(scratch, { recursive: true, force: true })
      }
    },
  )
}
