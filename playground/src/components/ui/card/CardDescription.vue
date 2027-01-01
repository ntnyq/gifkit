<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <p
    data-slot="card-description"
    :class="cn('text-gray-500 dark:text-gray-400 text-xs/normal', props.class)"
  >
    <slot />
  </p>
</template>
