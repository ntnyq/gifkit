<script setup lang="ts">
import { Pause, Play, Repeat2, SkipBack, SkipForward } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import IconButton from '@/components/common/IconButton.vue'
import { Slider } from '@/components/ui/slider'
import { Toggle } from '@/components/ui/toggle'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type { GifResult } from '@/types/studio'
import { playheadPosition } from '@/utils/preview'

const props = defineProps<{
  frames: GifResult['frames']
  loopCount: GifResult['info']['loop']
  index: number
  playing: boolean
  inspector: boolean
}>()
const loop = defineModel<boolean>('loop', { required: true })
const emit = defineEmits<{ seek: [index: number]; toggle: [] }>()
const { t } = useI18n()
const strip = computed(() => {
  const total = props.frames.length
  const count = Math.min(total, 10)

  return Array.from({ length: count }, (_, i) =>
    Math.floor((i * total) / count),
  )
})
</script>
<template>
  <div
    class="my-2.5 flex items-center justify-between gap-2.25 text-sm/tight font-medium tabular-nums tablet:my-3.75"
  >
    <div class="flex items-center gap-1 icon:w-4 icon:fill-current">
      <IconButton
        :label="t('view.previous')"
        @click="emit('seek', index - 1)"
      >
        <SkipBack />
      </IconButton>
      <IconButton
        variant="default"
        class="rounded-full"
        :label="playing ? t('view.pause') : t('view.play')"
        @click="emit('toggle')"
      >
        <Pause v-if="playing" /><Play v-else />
      </IconButton>
      <IconButton
        :label="t('view.next')"
        @click="emit('seek', index + 1)"
      >
        <SkipForward />
      </IconButton>
    </div>
    <span
      >{{ t('view.frame') }} {{ index + 1 }}
      <span class="font-normal leading-relaxed text-gray-500 dark:text-gray-400"
        >/ {{ frames.length }}</span
      ></span
    >
    <Tooltip>
      <TooltipTrigger
        as="span"
        class="inline-flex"
      >
        <Toggle
          :model-value="inspector ? loopCount === 0 : loop"
          :disabled="inspector"
          :aria-label="t('view.loop')"
          @update:model-value="loop = $event"
        >
          <Repeat2 />
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>{{
        inspector ? t('inspect.loop') + ' ' + loopCount : t('view.loop')
      }}</TooltipContent>
    </Tooltip>
  </div>
  <div
    class="relative flex min-h-8 gap-0.75 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-indigo-400 tablet:min-h-10.5"
  >
    <FrameCanvas
      v-for="i in strip"
      :key="i"
      :image="frames[i]"
      class="max-h-14 w-full min-w-0 flex-1 rounded-sm object-cover"
    />
    <div
      class="pointer-events-none absolute inset-x-0 -inset-y-1"
      aria-hidden="true"
    >
      <svg class="size-full overflow-visible">
        <svg
          :x="playheadPosition(index, frames.length)"
          class="size-full overflow-visible"
        >
          <rect
            x="-1.5"
            width="3"
            height="100%"
            rx="1.5"
            paint-order="stroke"
            class="fill-white dark:fill-gray-800 stroke-indigo-600 dark:stroke-indigo-300 stroke-4"
          />
          <path
            d="M-5.5 -2h11v5L0 7l-5.5-4z"
            class="fill-indigo-600 dark:fill-indigo-300"
          />
        </svg>
      </svg>
    </div>
    <Slider
      v-if="frames.length > 1"
      :model-value="[index]"
      :max="frames.length - 1"
      :aria-label="t('view.frame')"
      class="absolute inset-0 h-full opacity-0 cursor-pointer"
      @update:model-value="emit('seek', $event?.[0] ?? 0)"
    />
  </div>
</template>
