<script setup lang="ts">
import { reactiveOmit } from '@vueuse/core'
import type { ProgressRootProps } from 'reka-ui'
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = withDefaults(
  defineProps<ProgressRootProps & { class?: HTMLAttributes['class'] }>(),
  {
    modelValue: 0,
    max: 100,
  },
)

const delegatedProps = reactiveOmit(props, 'class')
</script>

<template>
  <ProgressRoot
    v-slot="{ modelValue }"
    data-slot="progress"
    v-bind="delegatedProps"
    :class="
      cn(
        'bg-indigo-600/20 dark:bg-indigo-300/20 relative h-2 w-full overflow-hidden rounded-full',
        props.class,
      )
    "
  >
    <ProgressIndicator
      as="svg"
      data-slot="progress-indicator"
      :viewBox="`0 0 ${max} 1`"
      preserveAspectRatio="none"
      aria-hidden="true"
      class="size-full fill-indigo-600 dark:fill-indigo-300"
    >
      <rect
        :width="modelValue ?? 0"
        height="1"
        class="motion-safe:transition-all"
      />
    </ProgressIndicator>
  </ProgressRoot>
</template>
