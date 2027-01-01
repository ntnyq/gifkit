<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import DitherField from '@/components/fields/DitherField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import SelectField from '@/components/fields/SelectField.vue'
import SwitchField from '@/components/fields/SwitchField.vue'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { LIMITS } from '@/config/query'
import { PREVIEW_BACKGROUNDS } from '@/config/studio'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { job, background },
} = useSettings()
const backgroundOptions = Object.keys(
  PREVIEW_BACKGROUNDS,
) as (keyof typeof PREVIEW_BACKGROUNDS)[]
const selectedBackground = computed({
  get() {
    return (
      backgroundOptions.find(
        key => PREVIEW_BACKGROUNDS[key] === background.value,
      ) ?? 'checker'
    )
  },
  set(key) {
    background.value = PREVIEW_BACKGROUNDS[key]
  },
})
</script>
<template>
  <ColorFields />
  <RangeField
    :model-value="job.threshold ?? 128"
    @update:model-value="job.threshold = $event"
    :label="t('alpha.threshold')"
    v-bind="LIMITS.threshold"
  />
  <DitherField
    :model-value="job.alphaDither ?? 'none'"
    @update:model-value="job.alphaDither = $event"
    :label="t('alpha.dither')"
  />
  <SwitchField
    :model-value="job.raw ?? false"
    @update:model-value="job.raw = $event"
    :label="t('alpha.raw')"
  />
  <Field
    v-if="!job.raw"
    orientation="horizontal"
  >
    <FieldLabel for="matte">{{ t('alpha.matte') }}</FieldLabel>
    <Input
      id="matte"
      type="color"
      v-model="job.matte"
      class="w-14 cursor-pointer p-1"
    />
  </Field>
  <SelectField
    v-model="selectedBackground"
    :label="t('alpha.background')"
    :options="backgroundOptions"
    :format="key => t('alpha.' + key)"
  />
  <FieldDescription>{{ t('alpha.help') }}</FieldDescription>
</template>
