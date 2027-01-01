<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <h3
    data-slot="card-title"
    :class="
      cn(
        'flex items-center gap-2.25 text-base tracking-tight font-semibold max-xs:text-sm',
        props.class,
      )
    "
  >
    <slot />
  </h3>
</template>
