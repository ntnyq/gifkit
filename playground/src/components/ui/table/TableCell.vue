<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <td
    data-slot="table-cell"
    :class="
      cn(
        'py-2.5 px-2 first:text-left align-middle whitespace-nowrap table-checkbox',
        props.class,
      )
    "
  >
    <slot />
  </td>
</template>
