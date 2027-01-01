<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSettings } from '@/examples/settings'
import RangeField from './RangeField.vue'
import SelectField from './SelectField.vue'

const { t } = useI18n()
const {
  studio: { job, capabilities, example },
} = useSettings()
</script>
<template>
  <SelectField
    v-model="job.width"
    :label="t(capabilities.isVideo ? 'settings.width' : 'stats.dimensions')"
    :options="example.query.width.options"
    :format="
      width =>
        capabilities.isVideo ? width + ' px' : width + ' × ' + (width * 9) / 16
    "
  />
  <RangeField
    v-if="!capabilities.canEdit"
    v-model="job.fps"
    :label="t('settings.fps')"
    :min="example.query.fps.min"
    :max="example.query.fps.max"
  />
</template>
