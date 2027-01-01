<script setup lang="ts">
import { Loader2Icon } from '@lucide/vue'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <Loader2Icon
    aria-hidden="true"
    :class="cn('size-4 motion-safe:animate-spin', props.class)"
  />
</template>
