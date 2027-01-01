<script setup lang="ts">
import { useId } from 'vue'
import { Field, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'

defineProps<{ label: string }>()
const value = defineModel<boolean>({ required: true })
const id = useId()
</script>

<template>
  <Field orientation="horizontal">
    <FieldLabel :for="id">{{ label }}</FieldLabel>
    <Switch
      :id="id"
      v-model="value"
      :aria-label="label"
    />
  </Field>
</template>
