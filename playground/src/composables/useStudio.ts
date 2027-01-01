import { decodeGifFrame } from '@ntnyq/gifkit/decode'
import { usePreferredReducedMotion } from '@vueuse/core'
import {
  computed,
  ref,
  shallowRef,
  watch,
  reactive,
  onScopeDispose,
  toRaw,
} from 'vue'
import { DEFAULT_PREVIEW, DEFAULT_SETTINGS_CONTROLS } from '@/config/query'
import { SCENES } from '@/config/studio'
import { DEFAULT_MODE } from '@/examples'
import { getExample } from '@/router/url'
import type {
  Controls,
  EncoderRequest,
  GifJob,
  GifResult,
  Mode,
  Scene,
} from '@/types/studio'
import { save, saveFrame } from '@/utils/save'

export type Studio = ReturnType<typeof useStudio>

function createJob(mode: Mode, scene: Scene): GifJob {
  return {
    mode,
    scene,
    ...getExample(mode).defaults,
    palette: [],
    clip: undefined,
  }
}

export function useStudio() {
  const job = reactive(createJob(DEFAULT_MODE, SCENES[0]))
  const videoFile = shallowRef<File>()
  const sourceKey = ref(0)
  const background = ref(DEFAULT_PREVIEW.background)
  const encoded = shallowRef<GifResult>()
  const variant = ref(0)
  const result = computed(() => {
    const output = encoded.value
    const selected = output?.comparisons[variant.value]

    return output && selected ? { ...output, ...selected } : output
  })
  const palette = computed(() =>
    job.palette.length ? job.palette : (result.value?.palette ?? []),
  )
  const index = ref(0)
  const motion = usePreferredReducedMotion()
  const isPlaying = ref(motion.value !== 'reduce')
  const isBusy = ref(true)
  const message = ref('')
  const filename = ref('')
  const example = computed(() => getExample(job.mode))
  const capabilities = computed(() => example.value.capabilities)
  const view = ref<string>(example.value.views[0])
  const split = ref(DEFAULT_PREVIEW.split)
  const zoom = ref(DEFAULT_PREVIEW.zoom)
  const frame = computed(() => result.value?.frames[index.value])
  const patch = computed(() =>
    result.value && view.value === 'Patch'
      ? decodeGifFrame(result.value.bytes, index.value, { mode: 'patch' })
      : undefined,
  )
  const durationMs = computed(
    () =>
      result.value?.frames.reduce((sum, { delayMs }) => sum + delayMs, 0) ?? 0,
  )
  let loadId = 0
  let repeats = 0

  function resetPreview() {
    background.value = DEFAULT_PREVIEW.background
    index.value = 0
    view.value = example.value.views[0]
    split.value = DEFAULT_PREVIEW.split
    zoom.value = DEFAULT_PREVIEW.zoom
    repeats = 0
    isPlaying.value = motion.value !== 'reduce'
  }

  function resetSettings(controls: Controls) {
    Object.assign(job, example.value.defaults, { palette: [] })
    Object.assign(controls, DEFAULT_SETTINGS_CONTROLS)
    resetPreview()
  }

  function reset(mode: Mode, scene = job.scene) {
    loadId++
    sourceKey.value++
    videoFile.value = undefined
    Object.assign(job, createJob(mode, scene), {
      file: undefined,
      image: undefined,
    })
    filename.value = ''
    encoded.value = undefined
    resetPreview()
  }

  function setMode(mode: Mode) {
    if (mode === job.mode) {
      return
    }

    const name = filename.value
    const image = job.image

    reset(mode)

    if (image && capabilities.value.isStill) {
      job.image = image
      filename.value = name
    }
  }

  watch(
    job,
    (_, __, onCleanup) => {
      message.value = ''

      if (capabilities.value.requiresClip && !job.clip) {
        encoded.value = undefined
        isBusy.value = false

        return
      }

      isBusy.value = true
      let worker: Worker | undefined
      let active = true

      function stop() {
        active = false
        worker?.terminate()
        worker = undefined
      }

      function finish(data: GifResult | { message: string }) {
        if (!active) {
          return
        }

        stop()
        isBusy.value = false

        if ('message' in data) {
          encoded.value = undefined
          message.value = data.message
        } else {
          index.value = 0
          repeats = 0
          encoded.value = data
        }
      }

      const timer = setTimeout(() => {
        try {
          worker = new Worker(new URL('@/gif/worker.ts', import.meta.url), {
            type: 'module',
          })
          worker.addEventListener(
            'message',
            ({ data }: MessageEvent<GifResult | { message: string }>) =>
              finish(data),
          )
          worker.addEventListener('error', event =>
            finish({ message: event.message || 'error.encode' }),
          )
          worker.addEventListener('messageerror', () =>
            finish({ message: 'error.encode' }),
          )
          worker.postMessage(
            {
              job: toRaw(job),
              capabilities: capabilities.value,
            } satisfies EncoderRequest,
            [],
          )
        } catch {
          finish({ message: 'error.encode' })
        }
      }, 90)

      onCleanup(() => {
        clearTimeout(timer)
        stop()
      })
    },
    { immediate: true, flush: 'sync' },
  )
  watch(
    [isPlaying, frame],
    ([active, current], _, onCleanup) => {
      if (!active || !current || result.value!.frames.length < 2) {
        return
      }

      const timer = setTimeout(() => {
        const { frames, info } = result.value!

        if (index.value === frames.length - 1) {
          if (info.loop === 'once' || (info.loop > 0 && repeats >= info.loop)) {
            isPlaying.value = false

            return
          }

          repeats++
        }

        index.value = (index.value + 1) % frames.length
      }, current.delayMs || 100)

      onCleanup(() => clearTimeout(timer))
    },
    { immediate: true },
  )

  function togglePlayback() {
    if (!isPlaying.value && index.value === result.value!.frames.length - 1) {
      index.value = 0
      repeats = 0
    }

    isPlaying.value = !isPlaying.value
  }

  function seek(position: number) {
    isPlaying.value = false
    index.value =
      (position + result.value!.frames.length) % result.value!.frames.length
  }

  async function loadFile(file?: File) {
    if (!file) {
      return
    }

    const id = ++loadId

    try {
      if (
        file.type.startsWith('video/') ||
        /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)
      ) {
        reset('Video to GIF')
        videoFile.value = file
        filename.value = file.name

        return
      }

      if (file.size > 20 * 1024 * 1024) {
        throw new Error('error.file')
      }

      if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) {
        const buffer = await file.arrayBuffer()

        if (id !== loadId) {
          return
        }

        reset('GIF Inspector')
        job.file = buffer
      } else {
        const bitmap = await createImageBitmap(file)

        if (id !== loadId) {
          bitmap.close()

          return
        }

        const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
        const canvas = new OffscreenCanvas(
          Math.max(1, Math.round(bitmap.width * scale)),
          Math.max(1, Math.round(bitmap.height * scale)),
        )
        const ctx = canvas.getContext('2d')!

        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        reset(capabilities.value.isStill ? job.mode : 'Palette Studio')
        job.image = ctx.getImageData(0, 0, canvas.width, canvas.height)
      }

      filename.value = file.name
    } catch (cause) {
      if (id === loadId) {
        message.value = cause instanceof Error ? cause.message : 'error.encode'
      }
    }
  }

  onScopeDispose(() => loadId++)

  function download() {
    const gif = result.value

    if (isBusy.value || !gif) {
      return
    }

    if (capabilities.value.isInspector) {
      const image = patch.value ?? frame.value!

      return saveFrame(
        new ImageData(image.pixels, image.width, image.height),
        index.value,
      )
    } else {
      save(
        new Blob([gif.bytes], { type: 'image/gif' }),
        (filename.value
          ? filename.value.replace(/\.[^.]+$/, '')
          : job.scene.toLowerCase().replaceAll(' ', '-')) + '.gif',
      )
    }
  }

  return {
    job,
    example,
    capabilities,
    videoFile,
    sourceKey,
    background,
    result,
    palette,
    frame,
    index,
    isPlaying,
    togglePlayback,
    isBusy,
    message,
    filename,
    view,
    split,
    zoom,
    patch,
    durationMs,
    variant,
    reset,
    resetSettings,
    setMode,
    seek,
    loadFile,
    download,
  }
}
