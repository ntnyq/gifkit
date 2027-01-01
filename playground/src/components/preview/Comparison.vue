<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { GifResult } from '@/types/studio'
import { formatSize } from '@/utils/format'

const props = defineProps<{ result: GifResult; index: number; stage: string }>()
const selected = defineModel<number>({ required: true })
const { t } = useI18n()

function getFrame(i: number) {
  const group = props.result.comparisons[i]!

  if (group.after.length) {
    if (props.stage === 'after') {
      return group.after[props.index]
    }

    if (props.stage === 'before') {
      return group.after[props.index - 1]
    }
  }

  return group.frames[props.index]
}
</script>
<template>
  <ToggleGroup
    type="single"
    :model-value="selected"
    :spacing="2"
    class="grid w-full grid-cols-2 items-stretch"
    @update:model-value="typeof $event === 'number' && (selected = $event)"
  >
    <ToggleGroupItem
      v-for="(group, i) in result.comparisons"
      :key="group.key"
      class="block h-auto whitespace-normal"
      :value="i"
    >
      <AspectRatio :ratio="16 / 9">
        <FrameCanvas
          v-if="getFrame(i)"
          :image="getFrame(i)!"
          class="w-full"
        />
      </AspectRatio>
      <strong class="mt-1.5 block">{{ t(group.key) }}</strong>
      <div class="font-normal leading-relaxed text-gray-600 dark:text-gray-300">
        {{ formatSize(group.bytes.length) }} · {{ group.elapsed.toFixed(1) }} ms
      </div>
      <small
        v-if="!group.after.length"
        class="block leading-snug"
        >{{ t('strategy.error') }} {{ group.mae.toFixed(2) }} ·
        {{ t('strategy.drift') }} {{ group.drift?.toFixed(2) ?? '—' }}</small
      >
    </ToggleGroupItem>
  </ToggleGroup>
</template>
