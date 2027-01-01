<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <th
    data-slot="table-head"
    :class="
      cn(
        'text-gray-600 dark:text-gray-300 h-9 px-2 text-right first:text-left align-middle font-medium whitespace-nowrap table-checkbox',
        props.class,
      )
    "
  >
    <slot />
  </th>
</template>
