<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSettings } from '@/examples/settings'
import DitherField from './DitherField.vue'
import RangeField from './RangeField.vue'

const { t } = useI18n()
const {
  studio: { job, example },
} = useSettings()
</script>
<template>
  <RangeField
    v-model="job.colors"
    :label="t('settings.colors')"
    :min="example.query.colors.min"
    :max="example.query.colors.max"
    @update:model-value="job.palette = []"
  />
  <DitherField
    v-model="job.dither"
    :label="t('settings.dither')"
  />
</template>
