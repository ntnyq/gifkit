<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import SelectField from '@/components/fields/SelectField.vue'
import { FieldDescription } from '@/components/ui/field'
import { SELECT_OPTIONS } from '@/config/studio'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { zoom },
} = useSettings()
</script>
<template>
  <ColorFields />
  <SelectField
    v-model="zoom"
    :label="t('palette.zoom')"
    :options="SELECT_OPTIONS.zoom"
    :format="factor => factor + '×'"
  />
  <FieldDescription>{{ t('palette.compare') }}</FieldDescription>
</template>
