<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import PlaybackFields from '@/components/fields/PlaybackFields.vue'
import SelectField from '@/components/fields/SelectField.vue'
import SizeFields from '@/components/fields/SizeFields.vue'
import { FieldDescription } from '@/components/ui/field'
import { SELECT_OPTIONS } from '@/config/studio'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { view },
  controls,
} = useSettings()
</script>
<template>
  <SelectField
    v-model="controls.stage"
    :label="t('lab.stage')"
    :options="SELECT_OPTIONS.stage"
    :format="key => t('lab.' + key)"
    @update:model-value="view = 'Compare'"
  />
  <FieldDescription>{{ t('lab.help') }}</FieldDescription>
  <SizeFields />
  <ColorFields />
  <PlaybackFields />
</template>
