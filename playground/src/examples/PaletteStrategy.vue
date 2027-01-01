<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ColorFields from '@/components/fields/ColorFields.vue'
import PlaybackFields from '@/components/fields/PlaybackFields.vue'
import SizeFields from '@/components/fields/SizeFields.vue'
import { FieldDescription } from '@/components/ui/field'

const { t } = useI18n()
</script>
<template>
  <FieldDescription>{{ t('strategy.help') }}</FieldDescription>
  <SizeFields />
  <ColorFields />
  <PlaybackFields />
</template>
