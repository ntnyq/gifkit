<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <p
    data-slot="field-description"
    :class="
      cn(
        'text-gray-500 dark:text-gray-400 text-xs leading-normal font-normal group-has-horizontal/field:text-balance',
        'last:mt-0 nth-last-2:-mt-1 after-legend:-mt-1.5',
        'child-link:hover:text-indigo-600 dark:child-link:hover:text-indigo-300 child-link:underline child-link:underline-offset-4',
        props.class,
      )
    "
  >
    <slot />
  </p>
</template>
