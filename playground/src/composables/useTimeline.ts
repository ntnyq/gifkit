/* oxlint-disable eslint/no-await-in-loop -- Limit peak memory while decoding local images. */
import {
  computed,
  ref,
  shallowRef,
  watch,
  watchEffect,
  onScopeDispose,
} from 'vue'
import { LIMITS } from '@/config/query'
import { GIF_LIMITS } from '@/config/studio'
import {
  arrange,
  checkGifSize,
  checkSize,
  readFrames,
  resize,
  createSample,
  planSheet,
  sliceSheet,
} from '@/gif/frames'
import type { InputFrame, Controls } from '@/types/studio'
import { save, saveFrame } from '@/utils/save'
import type { Studio } from './useStudio'

const FRAME_TYPE = 'application/x-gifkit-frame'

export function useTimeline(studio: Studio, controls: Controls) {
  const { job, filename, message, isPlaying } = studio

  const { editor } = studio.capabilities.value
  const isEditor = editor === 'gif'
  const isSheet = editor === 'sheet'
  const isSequence = editor === 'sequence'
  const source = shallowRef(createSample(job.scene, isEditor))
  const sheet = shallowRef<ImageData>()
  const activeIndex = ref(0)
  const isLoading = ref(false)
  const frameError = ref('')
  const atlas = shallowRef<OffscreenCanvas>()
  const metadata = shallowRef<object>()
  const preview = shallowRef<ImageData>()
  let importId = 0

  onScopeDispose(() => importId++)

  const timeline = computed(() => {
    const original = source.value.map(({ delay }, id) => ({
      id,
      delay,
    }))

    if (!controls.order) {
      return original
    }

    const edits = controls.order.split('-').map(pair => {
      const [id = 0, delay = 0] = pair.split(':').map(Number)

      return {
        id,
        delay,
      }
    })

    return edits.every(
      entry =>
        source.value[entry.id] && entry.delay >= 0 && entry.delay <= 655350,
    )
      ? edits
      : original
  })

  // Old shared URLs may refer to a longer local timeline.
  if (isEditor) {
    const length = timeline.value.length

    controls.to = Math.min(controls.to, length)

    if (controls.from > (controls.to || length)) {
      controls.from = 1
    }
  }

  function commit(order: typeof timeline.value, position: number) {
    if (!order.length || order.length > LIMITS.count.max) {
      return
    }

    activeIndex.value = Math.min(order.length - 1, Math.max(0, position))
    controls.order = order.map(({ id, delay }) => id + ':' + delay).join('-')
    controls.from = Math.min(controls.from, order.length)
    controls.to = Math.min(controls.to, order.length)
    isPlaying.value = false
  }

  function selectFrame(position: number) {
    activeIndex.value = position
    const last = controls.to || timeline.value.length

    if (
      position >= controls.from - 1 &&
      position < last &&
      studio.result.value
    ) {
      const index =
        controls.direction === 'reverse'
          ? last - position - 1
          : position - controls.from + 1

      studio.seek(index)
    }
  }

  watch(studio.result, result => {
    if (result && !isPlaying.value && !isSheet) {
      selectFrame(activeIndex.value)
    }
  })

  function moveFrame(from: number, to: number) {
    const order = timeline.value.slice()

    if (from === to || !order[from] || !order[to]) {
      return
    }

    order.splice(to, 0, ...order.splice(from, 1))
    commit(order, to)
  }

  let dragged: (typeof timeline.value)[number] | undefined

  function startDrag(transfer: DataTransfer | null, index: number) {
    dragged = timeline.value[index]
    transfer?.setData(FRAME_TYPE, String(index))
  }

  function endDrag() {
    dragged = undefined
  }

  function dropFrame(transfer: DataTransfer | null, to: number) {
    const from = dragged ? timeline.value.indexOf(dragged) : -1

    endDrag()

    if (transfer?.files.length) {
      return importFiles(Array.from(transfer.files))
    }

    if (from >= 0 && transfer?.getData(FRAME_TYPE) === String(from)) {
      moveFrame(from, to)
    }
  }

  function editFrame(action: string) {
    let order = timeline.value.slice()
    const i = activeIndex.value

    if (action === 'delete' && order.length > 1) {
      const { id } = order.splice(i, 1)[0]!

      // Sample IDs must remain stable for links. Local sources can be compacted.
      if (filename.value && !order.some(entry => entry.id === id)) {
        source.value = source.value.toSpliced(id, 1)

        order = order.map(entry =>
          entry.id > id ? { ...entry, id: entry.id - 1 } : entry,
        )
      }
    }

    if (action === 'duplicate') {
      order.splice(i, 0, order[i]!)
    }

    commit(order, action === 'duplicate' ? i + 1 : i)
  }

  function setDelay(delay: number, all: boolean) {
    const delayMs = Math.min(
      LIMITS.delay.max,
      Math.max(LIMITS.delay.min, Math.round(delay / 10) * 10),
    )

    commit(
      timeline.value.map((entry, i) =>
        all || activeIndex.value === i ? { ...entry, delay: delayMs } : entry,
      ),
      activeIndex.value,
    )
  }

  async function importFiles(files: File[]) {
    if (!files.length) {
      return
    }

    const id = ++importId

    isLoading.value = true
    message.value = ''

    try {
      const first = files[0]!

      if (files.some(file => file.size > 20 * 1024 * 1024)) {
        throw new Error('error.file')
      }

      const isGif = first.type === 'image/gif' || /\.gif$/i.test(first.name)

      if (isEditor && !isGif) {
        throw new Error('error.gif')
      }

      let frames: InputFrame[] = []
      let inputSheet: ImageData | undefined
      let loop: 'once' | number = 0

      if (!isSequence && isGif) {
        const bytes = new Uint8Array(await first.arrayBuffer())
        const decoded = readFrames(bytes)

        frames = decoded.frames
        loop = decoded.loop
      } else {
        if (files.length > LIMITS.count.max) {
          throw new Error('error.limit')
        }

        let pixels = 0

        for (const file of isSheet ? [first] : files) {
          const bitmap = await createImageBitmap(file)

          try {
            if (id !== importId) {
              return
            }

            const { width, height } = bitmap

            checkSize(width, height)
            const scale = isSheet
              ? 1
              : Math.min(1, 1280 / Math.max(width, height))
            const canvas = new OffscreenCanvas(
              Math.max(1, Math.round(width * scale)),
              Math.max(1, Math.round(height * scale)),
            )

            pixels += canvas.width * canvas.height

            if (pixels > GIF_LIMITS.maxDecodedPixels) {
              throw new Error('error.limit')
            }

            const ctx = canvas.getContext('2d')!

            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height)

            if (isSheet) {
              inputSheet = image
            } else {
              frames.push({ image, delay: controls.delay })
            }
          } finally {
            bitmap.close()
          }
        }
      }

      if (id !== importId) {
        return
      }

      if (isSequence && filename.value) {
        const combined = [...source.value, ...frames]

        if (
          combined.length > LIMITS.count.max ||
          timeline.value.length + frames.length > LIMITS.count.max ||
          combined.reduce(
            (sum, frame) => sum + frame.image.width * frame.image.height,
            0,
          ) > GIF_LIMITS.maxDecodedPixels
        ) {
          throw new Error('error.limit')
        }

        const appended = frames.map(({ delay }, i) => ({
          id: source.value.length + i,
          delay,
        }))

        commit([...timeline.value, ...appended], timeline.value.length)
        source.value = combined
      } else {
        activeIndex.value = 0
        sheet.value = inputSheet

        if (frames.length) {
          source.value = frames
        }

        controls.from = 1
        controls.to = 0
        controls.order = ''
        controls.cycles = loop === 'once' ? 0 : loop
        job.loop = loop !== 'once'
      }

      filename.value = first.name
    } catch (cause) {
      if (id === importId) {
        message.value = cause instanceof Error ? cause.message : 'error.encode'
      }
    } finally {
      if (id === importId) {
        isLoading.value = false
      }
    }
  }

  watchEffect(() => {
    try {
      const frames = sheet.value
        ? sliceSheet(
            sheet.value,
            controls.columns,
            controls.rows,
            controls.gap,
            controls.count,
            controls.delay,
          )
        : timeline.value.map(entry => ({
            image: source.value[entry.id]!.image,
            delay: entry.delay,
          }))
      const ordered = arrange(
        frames,
        isEditor ? controls.from : 1,
        isEditor ? controls.to : 0,
        controls.direction,
      )
      const first = frames[0]!.image
      const width = isSequence
        ? job.width
        : Math.max(1, Math.round((first.width * controls.scale) / 100))
      const height = isSequence
        ? (width * 9) / 16
        : Math.max(1, Math.round((first.height * controls.scale) / 100))

      checkGifSize(width, height, ordered.length)
      const resized = new Map<ImageData, ImageData>()
      const images = ordered.map(({ image }) => {
        let output = resized.get(image)

        if (!output) {
          output = resize(image, width, height, controls.fit)
          resized.set(image, output)
        }

        return output
      })
      const delays = ordered.map(frame =>
        frame.delay === 0
          ? 0
          : Math.min(
              655350,
              Math.max(10, Math.round(frame.delay / controls.speed / 10) * 10),
            ),
      )

      if (isSheet) {
        const layout = planSheet(
          width,
          height,
          images.length,
          controls.columns,
          controls.gap,
        )
        const canvas = new OffscreenCanvas(layout.width, layout.height)
        const ctx = canvas.getContext('2d')!
        const cells = layout.cells.map((cell, i) => {
          ctx.putImageData(images[i]!, cell.x, cell.y)

          return {
            ...cell,
            delayMs: delays[i],
          }
        })

        atlas.value = canvas
        preview.value = ctx.getImageData(0, 0, layout.width, layout.height)
        metadata.value = { ...layout, cells }
      }

      frameError.value = ''
      job.clip = {
        images,
        delays,
        durationMs: delays.reduce((sum, delay) => sum + delay, 0),
        cycles: controls.cycles,
      }
    } catch (cause) {
      job.clip = undefined
      preview.value = undefined
      frameError.value =
        cause instanceof Error && cause.message.startsWith('error.')
          ? cause.message
          : 'error.encode'
    }
  })

  async function exportSheet(json: boolean) {
    if (json) {
      save(
        new Blob([JSON.stringify(metadata.value, null, 2)], {
          type: 'application/json',
        }),
        'sprites.json',
      )
    } else if (atlas.value) {
      save(await atlas.value.convertToBlob(), 'sprites.png')
    }
  }

  function exportFrame() {
    const index = activeIndex.value

    return saveFrame(source.value[timeline.value[index]!.id]!.image, index)
  }

  return {
    activeIndex,
    isEditor,
    isSheet,
    isSequence,
    source,
    sheet,
    timeline,
    isLoading,
    frameError,
    preview,
    selectFrame,
    editFrame,
    moveFrame,
    startDrag,
    endDrag,
    dropFrame,
    setDelay,
    importFiles,
    exportSheet,
    exportFrame,
  }
}
