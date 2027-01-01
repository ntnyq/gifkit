<script setup lang="ts" generic="T extends string | number">
import { useId } from 'vue'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

defineProps<{
  label: string
  options: readonly T[]
  format: (value: T) => string
}>()
const value = defineModel<T>({ required: true })
const id = useId()
</script>

<template>
  <Field>
    <FieldLabel :for="id">{{ label }}</FieldLabel>
    <Select v-model="value">
      <SelectTrigger :id="id">
        <SelectValue>{{ format(value) }}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem
          v-for="option in options"
          :key="option"
          :value="option"
        >
          {{ format(option) }}
        </SelectItem>
      </SelectContent>
    </Select>
  </Field>
</template>
