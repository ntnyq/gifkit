import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'
import { useStudio } from '@/composables/useStudio'
import { useTimeline } from '@/composables/useTimeline'
import { DEFAULT_CONTROLS } from '@/config/query'
import { thumbnail } from '@/gif/frames'

vi.mock('@/gif/scenes', () => ({
  renderScene() {
    return {
      width: 320,
      height: 180,
      data: new Uint8ClampedArray(320 * 180 * 4).fill(255),
    }
  },
}))

class TestWorker extends EventTarget {
  static current: TestWorker
  terminate = vi.fn<() => void>()

  postMessage() {
    TestWorker.current = this
  }

  reply(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
}

class TestCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  getContext() {
    const { width, height } = this

    return {
      putImageData: vi.fn<() => void>(),
      drawImage: vi.fn<() => void>(),
      getImageData() {
        return {
          width,
          height,
        }
      },
    }
  }

  async convertToBlob() {
    return new Blob()
  }
}

let scope: ReturnType<typeof effectScope>

beforeEach(() => {
  scope = effectScope()
  vi.useFakeTimers()
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('OffscreenCanvas', TestCanvas)
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number,
      ) {}
    },
  )
})

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function sequence() {
  const studio = scope.run(useStudio)!
  const controls = reactive({ ...DEFAULT_CONTROLS })

  studio.setMode('Image Sequence')
  const editor = scope.run(() => useTimeline(studio, controls))!

  return {
    studio,
    controls,
    editor,
  }
}

function nextWorker() {
  vi.advanceTimersByTime(100)

  return TestWorker.current
}

const output = {
  comparisons: [],
  frames: [{ delayMs: 100 }, { delayMs: 100 }],
  palette: ['#ff0000', '#00ff00'],
}

it.each(['message', 'error', 'messageerror'])(
  'discards previous results after a worker %s failure',
  type => {
    const studio = scope.run(useStudio)!

    nextWorker().reply(output)
    expect(studio.result.value).toBe(output)
    studio.job.width = 160
    const cancelled = nextWorker()

    studio.job.width = 480
    const current = nextWorker()

    cancelled.reply(output)
    expect(studio.isBusy.value).toBe(true)

    if (type === 'message') {
      current.reply({ message: 'error.limit' })
    } else {
      current.dispatchEvent(new Event(type))
    }

    expect(studio.result.value).toBeUndefined()
    expect(studio.isBusy.value).toBe(false)
    expect(studio.message.value).toBeTruthy()
    expect(current.terminate).toHaveBeenCalledOnce()
    expect(() => studio.download()).not.toThrow()
  },
)

it('clears stale downloads when starting the next worker fails', () => {
  const studio = scope.run(useStudio)!

  nextWorker().reply(output)
  vi.stubGlobal('Worker', function UnavailableWorker() {
    throw new Error('Unavailable')
  })
  studio.job.width = 160
  vi.advanceTimersByTime(100)
  expect(studio.message.value).toBe('error.encode')
  expect(studio.result.value).toBeUndefined()
  expect(studio.isBusy.value).toBe(false)
})

it('retains the local source and timeline when reselecting the mode and resetting settings', () => {
  const { studio, controls, editor } = sequence()
  const key = studio.sourceKey.value

  studio.filename.value = 'first.png'
  editor.editFrame('duplicate')
  editor.setDelay(350, false)
  const order = controls.order

  studio.job.width = 160
  controls.speed = 2
  studio.setMode('Image Sequence')
  expect(studio.job.width).toBe(160)
  studio.resetSettings(controls)
  expect(studio.sourceKey.value).toBe(key)
  expect(studio.filename.value).toBe('first.png')
  expect(controls.order).toBe(order)
  expect(editor.timeline.value[1]?.delay).toBe(350)
  expect(studio.job.width).toBe(320)
  expect(controls.speed).toBe(1)
})

it('bounds the thumbnail size and reuses it across duplicate frames', () => {
  const { editor } = sequence()
  const image = editor.source.value[0]!.image
  const preview = thumbnail(image)

  expect(preview).toMatchObject({ width: 90, height: 55 })
  expect(thumbnail(image)).toBe(preview)
  expect(thumbnail(editor.source.value[1]!.image)).not.toBe(preview)
})

it('restores an obsolete trim range against the actual sample timeline', () => {
  const studio = scope.run(useStudio)!
  const controls = reactive({ ...DEFAULT_CONTROLS, from: 15, to: 24 })

  studio.setMode('GIF Editor')
  const editor = scope.run(() => useTimeline(studio, controls))!

  expect(controls.from).toBe(1)
  expect(controls.to).toBe(editor.timeline.value.length)
  expect(editor.frameError.value).toBe('')
})

it('releases local image quota only after deleting the last copy and remaps remaining IDs', async () => {
  const { editor, studio } = sequence()
  const file = new File([], 'square.png', { type: 'image/png' })

  vi.stubGlobal('createImageBitmap', async () => ({
    width: 1280,
    height: 1280,
    close: vi.fn<() => void>(),
  }))
  await editor.importFiles(Array.from({ length: 9 }, () => file))
  const second = editor.source.value[1]

  editor.editFrame('duplicate')
  editor.editFrame('delete')
  expect(editor.source.value).toHaveLength(9)
  editor.selectFrame(0)
  editor.editFrame('delete')
  expect(editor.source.value).toHaveLength(8)
  expect(editor.source.value[editor.timeline.value[0]!.id]).toBe(second)
  await editor.importFiles([file])
  expect(studio.message.value).toBe('')
  expect(editor.timeline.value).toHaveLength(9)
  expect(editor.timeline.value[8]!.id).toBe(8)
})

it('keeps pending palette changes while the worker still reports the old colors', () => {
  const studio = scope.run(useStudio)!

  studio.setMode('Palette Studio')
  nextWorker().reply(output)
  studio.job.palette = studio.palette.value.with(0, '#112233')
  studio.job.palette = studio.palette.value.with(1, '#445566')
  expect(studio.palette.value).toEqual(['#112233', '#445566'])
  expect(output.palette).toEqual(['#ff0000', '#00ff00'])
})

it('accepts only a current internal frame drag and ignores invalid positions', () => {
  const { editor, controls } = sequence()
  const items = new Map<string, string>()
  const transfer = {
    files: [],
    setData: (key: string, value: string) => items.set(key, value),
    getData: (key: string) => items.get(key),
  } as unknown as DataTransfer

  transfer.setData('text/plain', 'outside')
  editor.dropFrame(transfer, 3)
  editor.startDrag(transfer, 0)
  editor.endDrag()
  editor.dropFrame(transfer, 3)
  editor.moveFrame(-1, 3)
  editor.moveFrame(0, 100)
  expect(controls.order).toBe('')
  editor.startDrag(transfer, 0)
  editor.dropFrame(transfer, 3)
  expect(editor.timeline.value[3]!.id).toBe(0)
})

it('names the PNG after the selected frame even if selection changes during conversion', async () => {
  const { editor } = sequence()
  const link = { download: '', click: vi.fn<() => void>() }

  vi.stubGlobal('document', { createElement: () => link })
  const saving = editor.exportFrame()

  editor.selectFrame(1)
  await saving
  expect(link.download).toBe('frame-1.png')
  vi.advanceTimersByTime(10000)
})
