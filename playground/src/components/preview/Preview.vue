<script setup lang="ts">
import { Maximize, Minimize } from '@lucide/vue'
import { useFullscreen } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import IconButton from '@/components/common/IconButton.vue'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Slider } from '@/components/ui/slider'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Studio } from '@/composables/useStudio'
import { DEFAULT_PREVIEW, LIMITS } from '@/config/query'
import { DITHERS } from '@/config/studio'
import { DITHER_LABELS, VIEW_KEYS } from '@/i18n/labels'
import type { Controls } from '@/types/studio'
import Comparison from './Comparison.vue'
import PreviewViewport from './PreviewViewport.vue'
import Timeline from './Timeline.vue'

const zoomClasses: Record<number, string> = {
  1: 'scale-100',
  2: 'scale-200',
  4: 'scale-400',
  8: 'scale-800',
}

const props = defineProps<{
  studio: Studio
  controls: Controls
}>()
const { t } = useI18n()
const {
  job,
  example,
  capabilities,
  background,
  result,
  frame,
  index,
  isPlaying,
  togglePlayback,
  isBusy,
  message,
  view,
  split,
  zoom,
  patch,
  seek,
} = props.studio
const stage = ref<HTMLElement>()
const { toggle: toggleFullscreen, isFullscreen } = useFullscreen(stage)
const optimizationRect = computed(() =>
  capabilities.value.isOptimizer && view.value === 'GIF'
    ? frame.value?.rect
    : undefined,
)
</script>
<template>
  <Card class="grow gap-0 px-2.5 pb-3 tablet:px-4.5 tablet:pb-4.5">
    <Tabs
      v-model="view"
      class="grow gap-0"
    >
      <div
        class="h-12.5 flex items-center justify-between gap-2.25 tablet:h-15.5"
      >
        <TabsList>
          <TabsTrigger
            v-for="tab in example.views"
            :key="tab"
            :value="tab"
          >
            {{ tab === 'GIF' ? tab : t(VIEW_KEYS[tab]) }}
          </TabsTrigger>
        </TabsList>
        <div class="flex items-center gap-2">
          <span
            v-if="isBusy"
            role="status"
            class="flex items-center gap-2 text-indigo-600 dark:text-indigo-300 text-xs max-2xs:sr-only"
          >
            <Spinner /><span class="max-sm:sr-only">{{
              t('view.processing')
            }}</span>
          </span>
          <IconButton
            :label="isFullscreen ? t('view.exit') : t('view.full')"
            @click="toggleFullscreen()"
          >
            <Minimize v-if="isFullscreen" /><Maximize v-else />
          </IconButton>
        </div>
      </div>
      <div
        ref="stage"
        class="grid grow place-items-center min-h-24 grid-cols-1 tablet:min-h-40 overflow-auto [container-type:size]"
        :class="isFullscreen && 'bg-gray-900'"
      >
        <Button
          v-if="isFullscreen"
          variant="outline"
          size="icon"
          class="absolute top-2 right-2 z-10"
          :aria-label="t('view.exit')"
          @click="toggleFullscreen()"
        >
          <Minimize />
        </Button>
        <TabsContent
          v-for="tab in example.views"
          :key="tab"
          :value="tab"
          class="w-full"
          :class="
            tab === 'Compare' &&
            (capabilities.isComparison ? 'max-w-comparison' : 'max-w-dithers')
          "
        >
          <template v-if="frame && result">
            <Comparison
              v-if="capabilities.isComparison && tab === 'Compare'"
              :result="result"
              :index="index"
              :stage="controls.stage"
              v-model="controls.variant"
            />
            <ToggleGroup
              v-else-if="tab === 'Compare'"
              type="single"
              :model-value="DITHERS.indexOf(job.dither)"
              :spacing="2"
              class="grid w-full grid-cols-2"
              @update:model-value="
                typeof $event === 'number' && (job.dither = DITHERS[$event]!)
              "
            >
              <ToggleGroupItem
                v-for="(variant, i) in result.variants"
                :key="i"
                class="block h-auto p-1 text-sm/6 state-on:font-semibold"
                :value="i"
              >
                <div class="overflow-hidden">
                  <FrameCanvas
                    :image="variant"
                    class="w-full"
                    :class="zoomClasses[zoom]"
                  />
                </div>
                <span>{{
                  i === 0 ? t('settings.none') : DITHER_LABELS[i]
                }}</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <PreviewViewport
              v-else
              :image="tab === 'Original' ? result.originals[index] : frame"
              :patch="patch"
              :outline="optimizationRect"
              :original="tab === 'Split' ? result.originals[index] : undefined"
              :split="tab === 'Split' ? split : undefined"
              :fullscreen="isFullscreen"
              :background="background"
            >
              <Slider
                v-if="tab === 'Split'"
                v-bind="LIMITS.split"
                thumb-alignment="overflow"
                :model-value="[split]"
                @update:model-value="
                  split = $event?.[0] ?? DEFAULT_PREVIEW.split
                "
                :aria-label="t('view.portion')"
                class="absolute inset-0 size-full cursor-ew-resize opacity-0"
              />
            </PreviewViewport>
          </template>
          <AspectRatio
            v-else
            :ratio="16 / 9"
            class="grid place-items-center rounded-md bg-gray-100 dark:bg-gray-700"
          >
            <Skeleton
              v-if="!message"
              class="absolute inset-0"
            />
            <span class="relative">{{
              message ? t('view.failed') : t('view.preparing')
            }}</span>
          </AspectRatio>
        </TabsContent>
      </div>
    </Tabs>
    <Timeline
      v-if="result && frame && !capabilities.isStill"
      v-model:loop="job.loop"
      :frames="result.frames"
      :loop-count="result.info.loop"
      :index="index"
      :playing="isPlaying"
      :inspector="capabilities.isInspector"
      @seek="seek"
      @toggle="togglePlayback"
    />
  </Card>
</template>
