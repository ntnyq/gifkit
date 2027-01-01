<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div
    data-slot="card-footer"
    :class="
      cn('flex items-center justify-between gap-2 flex-wrap', props.class)
    "
  >
    <slot />
  </div>
</template>
