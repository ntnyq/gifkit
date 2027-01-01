<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Hint from '@/components/common/Hint.vue'
import ColorFields from '@/components/fields/ColorFields.vue'
import { Button } from '@/components/ui/button'
import { FieldDescription } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PALETTES } from '@/config/studio'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { job, palette },
} = useSettings()

function setColor(i: number, event: Event) {
  job.palette = palette.value.with(i, (event.target as HTMLInputElement).value)
}
</script>
<template>
  <ColorFields />
  <template v-if="palette.length"
    ><div class="flex gap-1 flex-wrap">
      <Button
        variant="outline"
        @click="job.palette = []"
      >
        {{ t('palette.auto') }}</Button
      ><Button
        v-for="(colors, name) in PALETTES"
        :key="name"
        variant="outline"
        @click="job.palette = [...colors]"
      >
        {{ name === 'Mono' ? t('palette.mono') : name }}
      </Button>
    </div>
    <div class="grid grid-cols-6 gap-2">
      <Hint
        v-for="(hex, i) in palette"
        :key="i"
        :text="hex"
      >
        <Input
          type="color"
          class="min-w-0 cursor-pointer p-0.5"
          :aria-label="t('palette.color', { n: i + 1 })"
          :model-value="hex"
          @change="setColor(i, $event)"
        />
      </Hint>
    </div>
    <FieldDescription>{{ t('palette.help') }}</FieldDescription>
  </template>
</template>
