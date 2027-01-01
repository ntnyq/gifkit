<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>

<template>
  <optgroup
    data-slot="native-select-optgroup"
    :class="
      cn(
        'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100',
        props.class,
      )
    "
  >
    <slot />
  </optgroup>
</template>
