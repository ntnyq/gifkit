<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div
    data-slot="alert-description"
    :class="
      cn(
        'text-gray-500 dark:text-gray-400 min-w-0 flex-1 text-sm paragraph:leading-relaxed',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
