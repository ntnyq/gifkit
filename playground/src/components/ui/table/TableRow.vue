<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <tr
    data-slot="table-row"
    :class="
      cn(
        'hover:bg-gray-200/50 dark:hover:bg-gray-600/50 state-selected:bg-gray-200 dark:state-selected:bg-gray-600 border-b transition-colors',
        props.class,
      )
    "
  >
    <slot />
  </tr>
</template>
