<script setup lang="ts">
import { Clock3, FileImage, Layers, Scaling, Timer } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Card } from '@/components/ui/card'
import type { GifResult } from '@/types/studio'
import { formatSize } from '@/utils/format'

const props = defineProps<{
  result: GifResult
  durationMs: number
  inspector: boolean
}>()
const { t } = useI18n()
const stats = computed(() => {
  const gif = props.result

  return [
    [Scaling, t('stats.dimensions'), gif.info.width + ' × ' + gif.info.height],
    [Layers, t('stats.frames'), gif.frames.length],
    [Clock3, t('stats.duration'), (props.durationMs / 1000).toFixed(2) + ' s'],
    [FileImage, t('stats.size'), formatSize(gif.bytes.length)],
    [Timer, t('stats.time'), Math.round(gif.elapsed) + ' ms'],
  ].slice(0, props.inspector ? 4 : 5)
})
</script>
<template>
  <Card class="flex-row justify-around gap-0 py-3 @2xl:py-4.75">
    <div
      v-for="[icon, label, value] in stats"
      :key="String(label)"
      class="flex-1 text-center not-first:border-l @max-stats:nth-5:hidden"
    >
      <span
        class="flex items-center justify-center gap-1.25 text-2xs text-gray-500 dark:text-gray-400 @2xl:text-xs"
      >
        <component
          :is="icon"
          class="hidden size-3.75 @2xl:block"
        />{{ label }}
      </span>
      <strong
        class="mt-1.75 block text-xs/tight font-semibold tabular-nums @2xl:text-sm/snug"
        >{{ value }}</strong
      >
    </div>
  </Card>
</template>
