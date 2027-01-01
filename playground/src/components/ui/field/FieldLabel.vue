<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { Label } from '@/components/ui/label'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <Label
    data-slot="field-label"
    :class="
      cn(
        'group/field-label peer/field-label flex w-fit gap-2 leading-snug group-is-disabled/field:opacity-50',
        'has-field:w-full has-field:flex-col has-field:rounded-md has-field:border child-field:p-4',
        'has-state-checked:bg-indigo-600/5 has-state-checked:border-indigo-600 dark:has-state-checked:border-indigo-300 dark:has-state-checked:bg-indigo-300/10',
        props.class,
      )
    "
  >
    <slot />
  </Label>
</template>
