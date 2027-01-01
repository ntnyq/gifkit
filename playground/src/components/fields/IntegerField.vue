<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Label } from '@/components/ui/label'
import { NumberField, NumberFieldInput } from '@/components/ui/number-field'

const props = defineProps<{
  label: string
  min: number
  max: number
  step?: number
  inline?: boolean
}>()
const value = defineModel<number>({ required: true })
const { locale } = useI18n()
const id = useId()

// Restore blank text before NumberField commits, even if the value is already at min.
function restoreEmptyInput(event: Event) {
  const input = event.target as HTMLInputElement

  if (!input.value.trim()) {
    input.value = String(props.min)
  }
}
</script>

<template>
  <NumberField
    :id="id"
    :model-value="value"
    :min="min"
    :max="max"
    :step="step ?? 1"
    :locale="locale"
    :format-options="{ useGrouping: false }"
    :class="inline && 'flex items-center justify-between gap-2'"
    disable-wheel-change
    @update:model-value="value = $event ?? min"
  >
    <Label
      :for="id"
      :class="!inline && 'text-xs text-gray-500 dark:text-gray-400'"
      >{{ label }}</Label
    >
    <NumberFieldInput
      @blur.capture="restoreEmptyInput"
      @keydown.enter.capture="restoreEmptyInput"
    />
  </NumberField>
</template>
