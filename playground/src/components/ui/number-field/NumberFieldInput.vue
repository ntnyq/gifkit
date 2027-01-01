<script setup lang="ts">
import { NumberFieldInput } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <NumberFieldInput
    data-slot="input"
    :class="
      cn(
        'flex h-7 w-21.25 rounded-md border bg-white dark:bg-gray-800 px-2 text-sm/tight tabular-nums shadow-sm transition-colors',
        'placeholder:text-gray-600 dark:placeholder:text-gray-300',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400',
        'disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  />
</template>
