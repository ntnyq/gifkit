<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import PlaybackFields from '@/components/fields/PlaybackFields.vue'
import SizeFields from '@/components/fields/SizeFields.vue'
import { formatSize } from '@/utils/format'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { frame, result },
} = useSettings()
</script>
<template>
  <SizeFields />
  <ColorFields />
  <PlaybackFields />
  <template v-if="result && frame">
    <div class="rounded-lg bg-indigo-50 dark:bg-indigo-500/20 p-3.5 text-sm/6">
      <p>{{ t('opt.full') }} {{ formatSize(result.baseline) }}</p>
      <p>{{ t('opt.output') }} {{ formatSize(result.bytes.length) }}</p>
      <strong>{{
        t('opt.saved', {
          value: ((1 - result.bytes.length / result.baseline) * 100).toFixed(1),
        })
      }}</strong>
      <p>
        {{ t('opt.area') }} {{ frame.rect.width }} × {{ frame.rect.height }}
      </p>
    </div>
  </template>
</template>
