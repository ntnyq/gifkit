<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import EditFields from '@/components/fields/EditFields.vue'
import IntegerField from '@/components/fields/IntegerField.vue'
import PlaybackFields from '@/components/fields/PlaybackFields.vue'
import { LIMITS } from '@/config/query'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { filename },
  controls,
} = useSettings()
</script>
<template>
  <EditFields />
  <IntegerField
    v-if="filename && !filename.toLowerCase().endsWith('.gif')"
    v-model="controls.delay"
    inline
    :label="t('inspect.delay') + ' (ms)'"
    v-bind="LIMITS.delay"
    :step="10"
  />

  <ColorFields />
  <PlaybackFields />
</template>
