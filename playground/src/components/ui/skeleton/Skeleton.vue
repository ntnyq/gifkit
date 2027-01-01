<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

interface SkeletonProps {
  class?: HTMLAttributes['class']
}

const props = defineProps<SkeletonProps>()
</script>

<template>
  <div
    data-slot="skeleton"
    :class="
      cn(
        'motion-safe:animate-pulse rounded-md bg-indigo-600/10 dark:bg-indigo-300/10',
        props.class,
      )
    "
  />
</template>
