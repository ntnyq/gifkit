<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { SELECT_OPTIONS } from '@/config/studio'
import { useSettings } from '@/examples/settings'
import SelectField from './SelectField.vue'

const { t } = useI18n()
const {
  controls,
  studio: { capabilities },
} = useSettings()
</script>
<template>
  <SelectField
    v-if="capabilities.editor === 'sequence'"
    v-model="controls.fit"
    :label="t('edit.fit')"
    :options="SELECT_OPTIONS.fit"
    :format="key => t('edit.' + key)"
  />
  <SelectField
    v-else
    v-model="controls.scale"
    :label="t('edit.scale')"
    :options="SELECT_OPTIONS.scale"
    :format="scale => scale + '%'"
  />
  <SelectField
    v-model="controls.direction"
    :label="t('edit.direction')"
    :options="SELECT_OPTIONS.direction"
    :format="key => t('edit.' + key)"
  />
  <SelectField
    v-model="controls.speed"
    :label="t('edit.speed')"
    :options="SELECT_OPTIONS.speed"
    :format="speed => speed + '×'"
  />
</template>
