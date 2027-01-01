<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LIMITS } from '@/config/query'
import { useSettings } from '@/examples/settings'
import IntegerField from './IntegerField.vue'
import SwitchField from './SwitchField.vue'

const { t } = useI18n()
const {
  studio: { job, capabilities },
  controls,
} = useSettings()
</script>
<template>
  <SwitchField
    v-model="job.loop"
    :label="t(capabilities.canEdit ? 'view.loop' : 'settings.forever')"
  />
  <SwitchField
    v-if="capabilities.canOptimize"
    v-model="job.optimize"
    :label="t('settings.optimize')"
  />
  <IntegerField
    v-if="capabilities.canEdit && job.loop"
    v-model="controls.cycles"
    inline
    :label="t('edit.cycles')"
    v-bind="LIMITS.cycles"
  />
</template>
