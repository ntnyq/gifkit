<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div
    data-slot="card"
    :class="
      cn(
        'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 mt-4.5 flex min-w-0 flex-col gap-3.5 rounded-2xl border shadow-sm shadow-black/3 max-tablet:mt-2.5 max-tablet:rounded-xl',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
