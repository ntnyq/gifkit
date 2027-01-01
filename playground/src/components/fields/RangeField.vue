<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { Field, FieldLabel } from '@/components/ui/field'
import { Slider } from '@/components/ui/slider'

defineProps<{ label: string; min: number; max: number }>()
const value = defineModel<number>({ required: true })
</script>
<template>
  <Field>
    <div class="flex items-center justify-between gap-2.25">
      <FieldLabel as="span">{{ label }}</FieldLabel>
      <Badge
        as="output"
        variant="secondary"
        class="min-w-11.5 rounded-md text-sm/tight tabular-nums"
        >{{ value }}</Badge
      >
    </div>
    <Slider
      :aria-label="label"
      :model-value="[value]"
      :min="min"
      :max="max"
      @update:model-value="value = $event?.[0] ?? min"
    />
  </Field>
</template>
