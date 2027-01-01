<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { DITHERS } from '@/config/studio'
import { DITHER_LABELS } from '@/i18n/labels'
import type { Dither } from '@/types/studio'
import SelectField from './SelectField.vue'

const { t } = useI18n()

defineProps<{ label: string }>()
const value = defineModel<Dither>({ required: true })

function formatDither(dither: Dither) {
  return dither === 'none'
    ? t('settings.none')
    : DITHER_LABELS[DITHERS.indexOf(dither)]!
}
</script>
<template>
  <SelectField
    v-model="value"
    :label="label"
    :options="DITHERS"
    :format="formatDither"
  />
</template>
