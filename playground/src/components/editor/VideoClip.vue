<script setup lang="ts">
import { Film, ChevronDown } from '@lucide/vue'
import { toRef, ref, watch, computed, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import type { Studio } from '@/composables/useStudio'
import { DEFAULT_CONTROLS, LIMITS } from '@/config/query'
import { CLIPS } from '@/config/studio'
import { captureClip, planClip } from '@/gif/video'
import type { Controls } from '@/types/studio'

const { t } = useI18n()
const props = defineProps<{
  studio: Studio
  controls: Controls
}>()
const { job, videoFile, message, isBusy } = props.studio

const url = videoFile.value
  ? URL.createObjectURL(videoFile.value)
  : import.meta.env.BASE_URL + CLIPS[job.scene] + '.mp4'
const player = ref<HTMLVideoElement>()
const duration = ref(0)
const aspect = ref(16 / 9)
const start = toRef(props.controls, 'start')
const end = toRef(props.controls, 'end')
const captured = ref(0)
const isCapturing = ref(false)
let controller: AbortController | undefined
const plan = computed(() => {
  try {
    if (end.value > duration.value) {
      return 'error.end'
    }

    return planClip(job.width, aspect.value, start.value, end.value, job.fps)
  } catch (cause) {
    return cause instanceof Error ? cause.message : 'error.unsupported'
  }
})

function readMetadata() {
  const video = player.value!

  if (!Number.isFinite(video.duration) || !video.videoWidth) {
    message.value = 'error.duration'

    return
  }

  aspect.value = video.videoWidth / video.videoHeight
  duration.value = video.duration
  end.value = Math.min(end.value, video.duration)

  if (start.value >= end.value) {
    start.value = 0
    end.value = Math.min(DEFAULT_CONTROLS.end, video.duration)
  }
}

function resetClip() {
  controller?.abort()
  isCapturing.value = false
  job.clip = undefined
  message.value = ''
}

async function convert() {
  const sampling = plan.value

  if (typeof sampling === 'string' || !player.value) {
    return
  }

  resetClip()
  const task = new AbortController()

  controller = task
  isCapturing.value = true
  captured.value = 0
  // Seek in a separate element to keep the source player interactive.
  const reader = document.createElement('video')

  reader.muted = true
  reader.preload = 'auto'
  reader.src = url

  try {
    await new Promise<void>((resolve, reject) => {
      reader.addEventListener('loadeddata', () => resolve(), { once: true })
      reader.addEventListener(
        'error',
        () => reject(new Error('error.unsupported')),
        { once: true },
      )
      task.signal.addEventListener('abort', () => reject(task.signal.reason), {
        once: true,
      })
      reader.load()
    })
    const clip = await captureClip(
      reader,
      sampling,
      start.value,
      task.signal,
      count => {
        captured.value = count
      },
    )

    if (!task.signal.aborted) {
      job.clip = clip
    }
  } catch (cause) {
    if (!task.signal.aborted) {
      message.value =
        cause instanceof Error ? cause.message : 'error.unsupported'
    }
  } finally {
    reader.removeAttribute('src')
    reader.load()

    if (controller === task) {
      isCapturing.value = false
    }
  }
}

watch([start, end, () => job.fps, () => job.width], resetClip, {
  flush: 'sync',
})
onScopeDispose(() => {
  controller?.abort()

  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url)
  }
})
</script>
<template>
  <Card class="p-4.5 max-xs:p-2.5">
    <details
      :open="!job.clip"
      class="group"
      @toggle="!($event.target as HTMLDetailsElement).open && player?.pause()"
    >
      <summary class="flex cursor-pointer items-center gap-2 font-semibold">
        <Film />{{ t('video.source')
        }}<ChevronDown class="ml-auto group-open:rotate-180" />
      </summary>
      <div class="mt-3 flex flex-col gap-3">
        <video
          ref="player"
          :src="url"
          controls
          muted
          playsinline
          preload="auto"
          class="w-full rounded-md max-h-video bg-black"
          @loadedmetadata="readMetadata"
          @error="message = 'error.unsupported'"
        ></video>
        <template v-if="duration">
          <CardContent class="grid grid-cols-2 gap-4">
            <Field
              v-for="part in ['start', 'end']"
              :key="part"
            >
              <FieldLabel :for="part">{{ t('video.' + part) }} (s)</FieldLabel>
              <Input
                :id="part"
                type="number"
                :min="LIMITS.time.min"
                :max="Math.min(duration, LIMITS.time.max)"
                step="0.01"
                :model-value="part === 'start' ? start : end"
                @input="
                  part === 'start'
                    ? (start = ($event.target as HTMLInputElement)
                        .valueAsNumber)
                    : (end = ($event.target as HTMLInputElement).valueAsNumber)
                "
              />
              <Button
                variant="link"
                class="h-auto justify-start p-0 text-xs whitespace-normal text-left"
                @click="
                  part === 'start'
                    ? (start = Number(player?.currentTime.toFixed(2)))
                    : (end = Math.min(
                        duration,
                        Number(player?.currentTime.toFixed(2)),
                      ))
                "
              >
                {{ t('video.playhead') }}
              </Button>
            </Field>
          </CardContent>
          <Alert
            v-if="typeof plan === 'string'"
            variant="destructive"
          >
            <AlertDescription>{{ t(plan) }}</AlertDescription>
          </Alert>
          <template v-else>
            <Progress
              v-if="isCapturing"
              :aria-label="t('video.generate')"
              :model-value="(captured / plan.count) * 100"
            />
            <CardFooter>
              <small
                >{{ plan.width }} × {{ plan.height }} ·
                {{ t('video.frames', { n: plan.count }) }} ·
                {{ (plan.durationMs / 1000).toFixed(2) }} s</small
              >
              <Button
                v-if="isCapturing"
                variant="outline"
                @click="resetClip"
              >
                {{ t('bench.cancel') }} {{ captured }}/{{ plan.count }}
              </Button>
              <Button
                v-else
                size="lg"
                :disabled="isBusy"
                @click="convert"
              >
                <Spinner v-if="isBusy" />{{
                  isBusy ? t('video.encoding') : t('video.generate')
                }}
              </Button>
            </CardFooter>
          </template>
        </template>
      </div>
    </details>
  </Card>
</template>
