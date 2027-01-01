import { readFileSync } from 'node:fs'
import { expect, expectTypeOf, it, vi } from 'vitest'
import { EXAMPLES, EXAMPLE_LIST } from '../playground/src/examples'
import { runJob as encode } from '../playground/src/gif/codec'
import { compareDisposals } from '../playground/src/gif/compare'
import {
  arrange,
  checkGifSize,
  checkSize,
  planSheet,
} from '../playground/src/gif/frames'
import { planClip } from '../playground/src/gif/video'
import { LOCALES } from '../playground/src/i18n/labels'
import { resolveLocale } from '../playground/src/i18n/locale'
import { createRoutes } from '../playground/src/router/routes'
import {
  buildQuery,
  parseQuery,
  getSlug,
  getExample,
} from '../playground/src/router/url'
import type { GifJob, Mode } from '../playground/src/types/studio'
import { cn } from '../playground/src/utils/cn'
import {
  frameRegion,
  playheadPosition,
  previewAspect,
} from '../playground/src/utils/preview'

vi.mock('../playground/src/gif/scenes', () => ({
  renderScene(_scene: string, phase: number) {
    const data = new Uint8ClampedArray(64 * 4).fill(255)

    data[Math.floor(phase * 64) * 4] = 0

    return {
      width: 64,
      height: 1,
      data,
    }
  },
}))

function runJob(job: GifJob) {
  return encode({ job, capabilities: getExample(job.mode).capabilities })
}

const job: GifJob = {
  mode: 'Animation Studio',
  scene: 'Pixel Sunset',
  width: 64,
  fps: 15,
  colors: 8,
  loop: true,
  dither: 'none',
  optimize: false,
  palette: [],
}

it.each([15, 24, 30])(
  'keeps the animation at two seconds when encoding at %i fps',
  fps => {
    const { frames } = runJob({ ...job, fps })

    expect(frames).toHaveLength(2 * fps)
    expect(frames.reduce((sum, frame) => sum + frame.delayMs, 0)).toBe(2000)
  },
)

it('compares delta frames with full frames using the same palette', () => {
  const mode = 'Optimization Lab'
  const full = runJob({ ...job, mode })
  const delta = runJob({ ...job, mode, optimize: true })

  expect(delta.baseline).toBe(full.bytes.length)
  expect(delta.frames[1]!.rect.width).toBeLessThan(64)
  expect(delta.frames.map(f => f.pixels)).toEqual(
    full.frames.map(f => f.pixels),
  )
})

it('inspects the exported GIF with its original delays and global palette', () => {
  const gif = runJob({ ...job, mode: 'Optimization Lab' })
  const result = runJob({
    ...job,
    mode: 'GIF Inspector',
    file: gif.bytes.buffer,
  })

  expect(result.info).toEqual(gif.info)
  expect(result.palette).toEqual(gif.palette)
})

it('exports the selected dithering preview', () => {
  const result = runJob({ ...job, mode: 'Dithering Lab', dither: 'atkinson' })

  expect(result.variants).toHaveLength(4)
  expect(result.frames[0]!.pixels).toEqual(result.variants[2]!.pixels)
})

it('writes edited palette colors to the output GIF', () => {
  const palette = ['#000000', '#ff9933']
  const result = runJob({ ...job, mode: 'Palette Studio', palette })

  expect(result.info.globalPalette?.colors).toEqual(
    Uint8Array.of(0, 0, 0, 255, 153, 51),
  )
})

it('preserves source alpha and applies the selected cutoff to the exported GIF', () => {
  const image = {
    data: Uint8ClampedArray.of(20, 30, 40, 100, 220, 90, 80, 200),
    width: 2,
    height: 1,
    colorSpace: 'srgb',
  } as ImageData
  const { frames } = runJob({
    ...job,
    mode: 'Transparency Lab',
    image,
    threshold: 150,
  })

  expect(frames[0]!.pixels[3]).toBe(0)
  expect(frames[0]!.pixels[7]).toBe(255)
  expect(image.data[3]).toBe(100)
})

it('keeps the selected video duration with a fractional frame count', () => {
  const image = {
    data: Uint8ClampedArray.of(0, 0, 0, 255),
    width: 1,
    height: 1,
    colorSpace: 'srgb',
  } as ImageData
  const { frames } = runJob({
    ...job,
    mode: 'Video to GIF',
    clip: { images: Array.from({ length: 23 }, () => image), durationMs: 1500 },
  })

  expect(frames.reduce((sum, frame) => sum + frame.delayMs, 0)).toBe(1500)
})

it('preserves portrait aspect ratios and rejects oversized or reversed clips', () => {
  expect(planClip(180, 9 / 16, 0.5, 2, 15)).toEqual({
    width: 180,
    height: 320,
    count: 23,
    durationMs: 1500,
  })
  expect(() => planClip(640, 9 / 16, 0, 10, 30)).toThrow(RangeError)
  expect(() => planClip(320, 1, 2, 1, 12)).toThrow(RangeError)
})
it('uses supported browser preferences in order and honors Chinese script tags', () => {
  expect(resolveLocale(['fr', 'ko-KR', 'en'])).toBe('ko')
  expect(resolveLocale(['ja-JP'])).toBe('ja')
  expect(resolveLocale(['zh-HK'])).toBe('zh-TW')
  expect(resolveLocale(['zh-Hans-TW'])).toBe('zh-CN')
  expect(resolveLocale(['zh-Hant'])).toBe('zh-TW')
  expect(resolveLocale(['de'])).toBe('en')
})

function languageSchema(locale: string) {
  const file = new URL(
    '../playground/src/i18n/' + locale + '.json',
    import.meta.url,
  )
  const messages: Record<string, Record<string, string>> = JSON.parse(
    readFileSync(file, 'utf8'),
  )

  return Object.fromEntries(
    Object.entries(messages).flatMap(([scope, values]) =>
      Object.entries(values).map(([key, text]) => [
        scope + '.' + key,
        text.match(/\{\w+\}/g) ?? [],
      ]),
    ),
  )
}

it.each(Object.keys(LOCALES))(
  'keeps scoped translation keys and parameters consistent for %s',
  locale => {
    expect(languageSchema(locale)).toEqual(languageSchema('en'))
  },
)

it('keeps discovered example names as a literal union', () => {
  expectTypeOf<'Animation Studio'>().toExtend<Mode>()
  expectTypeOf<string>().not.toExtend<Mode>()
  expectTypeOf(EXAMPLE_LIST[0]!.name).toEqualTypeOf<Mode>()
})

it('discovers every translated example and orders the sidebar from configuration', () => {
  const labels = Object.keys(languageSchema('en')).filter(key =>
    key.startsWith('mode.'),
  )
  const groups = Object.entries(EXAMPLES)
  const firstOrders = groups.map(([, examples]) => examples[0]!.order)

  expect(EXAMPLE_LIST.map(example => example.label).toSorted()).toEqual(
    labels.toSorted(),
  )
  expect(firstOrders).toEqual(firstOrders.toSorted((a, b) => a - b))
  expect(EXAMPLE_LIST.filter(example => example.isDefault)).toHaveLength(1)

  for (const [group, examples] of groups) {
    expect(examples.every(example => example.group === group)).toBe(true)
    expect(examples).toEqual(examples.toSorted((a, b) => a.order - b.order))
  }
})

it('registers a settings component and a unique route for each sidebar example', () => {
  const entries = Object.values(EXAMPLES).flat()
  const routes = createRoutes({})
  const fallback = routes.pop()

  expect(fallback?.redirect).toEqual({ name: 'Animation Studio' })
  expect(routes).toHaveLength(entries.length)
  expect(new Set(routes.map(route => route.path)).size).toBe(entries.length)
  expect(new Set(routes.map(route => route.name)).size).toBe(entries.length)

  for (const { name, settings } of entries) {
    expect(settings).toBeDefined()
    expect(routes).toContainEqual(
      expect.objectContaining({ name, path: '/' + getSlug(name) }),
    )
  }
})

it.each(EXAMPLE_LIST)(
  'restores $name defaults and supported preview tabs from the URL',
  ({ name, defaults, views }) => {
    const initial = parseQuery(name, {})

    expect(initial.settings).toMatchObject(defaults)
    expect(initial.view).toBe(views[0])
    expect(new Set(views).size).toBe(views.length)
    expect(parseQuery(name, { view: 'unknown' }).view).toBe(views[0])

    for (const view of views) {
      expect(parseQuery(name, { view: getSlug(view) }).view).toBe(view)
    }
  },
)

function modesWith(key: keyof (typeof EXAMPLE_LIST)[number]['capabilities']) {
  return EXAMPLE_LIST.filter(example => example.capabilities[key])
    .map(example => example.name)
    .toSorted()
}

it('preserves the preview and editing capabilities of each example', () => {
  expect(modesWith('isStill')).toEqual([
    'Dithering Lab',
    'Palette Studio',
    'Transparency Lab',
  ])
  expect(modesWith('canEdit')).toEqual([
    'GIF Editor',
    'Image Sequence',
    'Sprite Sheet',
  ])
  expect(modesWith('isComparison')).toEqual([
    'Disposal Lab',
    'Palette Strategy',
  ])
  expect(modesWith('isInspector')).toEqual(['GIF Inspector'])
  expect(modesWith('isOptimizer')).toEqual(['Optimization Lab'])
  expect(modesWith('isVideo')).toEqual(['Video to GIF'])
  expect(modesWith('isBenchmark')).toEqual(['Worker Benchmark'])
})

it.each(EXAMPLE_LIST)(
  'applies $name capabilities to shared settings and worker requests',
  ({ name, capabilities }) => {
    const { settings } = parseQuery(name, {
      optimize: '1',
      width: '640',
      fps: '30',
      palette: 'ff0000',
    })

    expect(settings.optimize).toBe(capabilities.canOptimize)
    expect(settings.width).toBe(capabilities.isComparison ? 320 : 640)
    expect(settings.fps).toBe(
      capabilities.isComparison ? getExample(name).defaults.fps : 30,
    )
    expect(settings.palette).toEqual(
      capabilities.image === 'palette' ? ['#ff0000'] : [],
    )
    expect(structuredClone(capabilities)).toEqual(capabilities)
  },
)

it.each(EXAMPLE_LIST)(
  'round-trips only the URL parameters registered for $name',
  ({ name, query, views }) => {
    const values = {
      scene: 'color-waves',
      view: getSlug(views[1]),
      split: '0',
      width: '160',
      fps: '12',
      colors: '32',
      dither: 'atkinson',
      loop: '0',
      optimize: '0',
      threshold: '0',
      alphaDither: 'stucki',
      matte: '#112233',
      raw: '1',
      background: '#6346e9',
      zoom: '4',
      palette: 'ff0000-00ff00',
      stage: 'after',
      variant: '3',
      workers: '6',
      fit: 'cover',
      direction: 'reverse',
      speed: '0.25',
      scale: '75',
      cycles: '65535',
      order: '1:150-0:100',
      from: '2',
      to: '4',
      columns: '5',
      rows: '2',
      gap: '1',
      count: '10',
      delay: '60000',
      start: '0.25',
      end: '1.75',
    }
    const initial = parseQuery(name, {})
    const restored = parseQuery(name, values)
    const params = buildQuery(name, restored)

    expect(buildQuery(name, initial)).toEqual({})
    expect(Object.keys(params).toSorted()).toEqual(
      Object.keys(query)
        .filter(key => key !== 'optimize' || initial.settings.optimize)
        .toSorted(),
    )
    expect(parseQuery(name, params)).toEqual(restored)
  },
)

it('discards foreign keys, duplicate values and invalid overrides in both directions', () => {
  const mode = 'Disposal Lab'
  const state = parseQuery(mode, {
    workers: '4',
    split: '20',
    speed: '2',
    zoom: '4',
    raw: '1',
    fps: '16',
    width: '640',
    variant: '4',
    stage: ['before', 'after'],
    view: 'split',
    colors: '2.5',
    loop: null,
  })

  expect(state).toEqual(parseQuery(mode, {}))
  state.settings.fps = Infinity
  state.settings.width = 480
  state.controls.stage = 'invalid'
  state.controls.workers = 6
  state.controls.variant = -1
  expect(buildQuery(mode, state)).toEqual({})
})

it('keeps sample edits shareable without exposing local frame order', () => {
  const mode = 'Image Sequence'
  const state = parseQuery(mode, { order: '1:100-0:200', fit: 'cover' })

  expect(buildQuery(mode, state)).toEqual({
    order: '1:100-0:200',
    fit: 'cover',
  })
  expect(buildQuery(mode, state, true)).toEqual({ fit: 'cover' })
  expect(parseQuery(mode, { order: '500:10' }).controls.order).toBe('')
})

it('restores shared settings while discarding invalid dimensions and file references', () => {
  const parsed = parseQuery('Palette Strategy', {
    scene: 'color-waves',
    variant: '2',
    colors: '16',
    fps: '999',
    width: '-1',
    file: 'private.gif',
    dither: 'stucki',
  })

  expect(parsed.settings).toMatchObject({
    scene: 'Color Waves',
    colors: 16,
    dither: 'stucki',
    width: 320,
    fps: 10,
  })
  expect(parsed.controls.variant).toBe(2)
  expect(parsed.settings).not.toHaveProperty('file')
})

it('restores numeric select values and fractional playback speed from shared settings', () => {
  const { controls, settings } = parseQuery('GIF Editor', {
    scale: '75',
    speed: '0.25',
    direction: 'reverse',
    dither: 'atkinson',
  })

  expect(controls).toMatchObject({
    scale: 75,
    speed: 0.25,
    direction: 'reverse',
  })
  expect(settings.dither).toBe('atkinson')
  expect(
    parseQuery('Worker Benchmark', { workers: '6' }).controls.workers,
  ).toBe(6)
  expect(parseQuery('Palette Strategy', { width: '480' }).settings.width).toBe(
    320,
  )
})

it('uses built-in preview ratios only for exact matches', () => {
  expect(previewAspect({ width: 320, height: 180 })).toBe('aspect-video')
  expect(previewAspect({ width: 128, height: 128 })).toBe('aspect-square')
  expect(previewAspect({ width: 321, height: 180 })).toBe('aspect-auto')
  expect(previewAspect({ width: 180, height: 320 })).toBe('aspect-auto')
})

it('positions patches and optimization outlines relative to the full GIF canvas', () => {
  const canvas = { width: 320, height: 180 }
  const rect = { left: 40, top: 36, width: 160, height: 45 }

  expect(frameRegion(canvas)).toEqual({ x: 0, y: 0, width: 320, height: 180 })
  expect(frameRegion(rect)).toEqual({ x: 40, y: 36, width: 160, height: 45 })
})

it('centers the playhead in the first, last and only frame', () => {
  expect(playheadPosition(0, 4)).toBe('12.5%')
  expect(playheadPosition(3, 4)).toBe('87.5%')
  expect(playheadPosition(0, 1)).toBe('50%')
})

it('lets callers override named preview and control utilities', () => {
  expect(cn('max-h-preview bg-white', 'max-h-screen bg-black')).toBe(
    'max-h-screen bg-black',
  )
  expect(cn('max-h-select gap-0', 'max-h-64 gap-2')).toBe('max-h-64 gap-2')
})

it('merges the responsive header height and gutter within their breakpoint', () => {
  expect(
    cn('h-14 px-3 tablet:h-17 tablet:px-gutter', 'tablet:h-16 tablet:px-6'),
  ).toBe('h-14 px-3 tablet:h-16 tablet:px-6')
})

it('resolves conflicting utilities only within the same component state', () => {
  expect(cn('horizontal:h-px vertical:h-full', 'vertical:h-5.5')).toBe(
    'horizontal:h-px vertical:h-5.5',
  )
  expect(
    cn(
      'state-checked:bg-indigo-50 dark:state-checked:bg-indigo-500/20 state-unchecked:bg-gray-300',
      'state-checked:bg-indigo-600',
    ),
  ).toBe(
    'dark:state-checked:bg-indigo-500/20 state-unchecked:bg-gray-300 state-checked:bg-indigo-600',
  )
  expect(
    cn(
      'bg-transparent dark:bg-gray-500/30 dark:hover:bg-gray-500/50',
      'bg-indigo-50 dark:bg-indigo-500/20',
    ),
  ).toBe('dark:hover:bg-gray-500/50 bg-indigo-50 dark:bg-indigo-500/20')
})

it('restores preview colors and uses the checkerboard for empty or invalid backgrounds', () => {
  const mode = 'Transparency Lab'

  expect(parseQuery(mode, { background: '#6346e9' }).background).toBe('#6346e9')
  expect(parseQuery(mode, { background: '' }).background).toBe('')
  expect(parseQuery(mode, { background: 'checker' }).background).toBe('')
  expect(parseQuery(mode, { background: 'unknown' }).background).toBe('')
})

it('trims before playback transformations without repeating turnaround frames', () => {
  const source = [1, 2, 3, 4, 5]

  expect(arrange(source, 2, 4, 'pingpong')).toEqual([2, 3, 4, 3])
  expect(arrange(source, 2, 4, 'reverse')).toEqual([4, 3, 2])
  expect(() => arrange(source, 5, 2, 'forward')).toThrow(RangeError)
})
it('retains individual image delays and loop counts after re-encoding', () => {
  const images = runJob(job).originals.slice(0, 3)
  const clip = { images, delays: [70, 250, 90], cycles: 4, durationMs: 410 }
  const output = runJob({ ...job, mode: 'Image Sequence', clip })

  expect(output.frames.map(frame => frame.delayMs)).toEqual(clip.delays)
  expect(output.info.loop).toBe(4)
})
it('places sprites in row-major order without outer padding', () => {
  const layout = planSheet(16, 12, 5, 3, 2)

  expect(layout).toMatchObject({ width: 52, height: 26, rows: 2 })
  expect(layout.cells[4]).toEqual({ x: 18, y: 14, width: 16, height: 12 })
  expect(() => planSheet(16, 16, 501, 4, 0)).toThrow(RangeError)
})
it('compares four palette strategies on identical timed frames', () => {
  const output = runJob({ ...job, mode: 'Palette Strategy', fps: 4 })

  expect(output.comparisons.map(group => group.key)).toEqual([
    'strategy.local',
    'strategy.global',
    'strategy.hybrid',
    'strategy.shared',
  ])

  for (const group of output.comparisons) {
    expect(group.frames).toHaveLength(8)
    expect(group.mae).toBeGreaterThanOrEqual(0)
    expect(group.frames.reduce((sum, f) => sum + f.delayMs, 0)).toBe(2000)
  }
})
it('shows the actual composited canvas after each disposal method', () => {
  const pixels = new Uint8Array(64 * 36 * 4).fill(255)
  const frames = Array.from({ length: 4 }, () => ({
    pixels,
    delayMs: 100,
  }))
  const outputs = compareDisposals(frames, { width: 64, height: 36 })
  const [unspecified, keep, background, previous] = outputs

  expect(keep!.after[1]!.pixels).toEqual(keep!.frames[1]!.pixels)
  expect(unspecified!.after[1]!.pixels).toEqual(keep!.after[1]!.pixels)
  expect(previous!.after[1]!.pixels).toEqual(previous!.frames[0]!.pixels)
  expect(
    background!.after[1]!.pixels.some((v, i) => i % 4 === 3 && v === 0),
  ).toBe(true)
})

it('keeps sample ranges in links and omits ranges tied to local files', () => {
  const gif = parseQuery('GIF Editor', { from: '3', to: '8', scale: '75' })
  const video = parseQuery('Video to GIF', {
    start: '0.5',
    end: '1.5',
    fps: '10',
  })

  expect(buildQuery('GIF Editor', gif)).toEqual({
    from: '3',
    to: '8',
    scale: '75',
  })
  expect(buildQuery('GIF Editor', gif, true)).toEqual({ scale: '75' })
  expect(buildQuery('Video to GIF', video)).toEqual({
    start: '0.5',
    end: '1.5',
    fps: '10',
  })
  expect(buildQuery('Video to GIF', video, true)).toEqual({ fps: '10' })
})

it('checks the GIF canvas before resizing while allowing larger input sheets', () => {
  expect(() => checkGifSize(2100, 2000, 1)).toThrow('error.limit')
  expect(() => checkGifSize(2000, 2000, 4)).not.toThrow()
  expect(() => checkGifSize(2000, 2000, 5)).toThrow('error.limit')
  expect(() => checkSize(2100, 2000)).not.toThrow()
})
