<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import type { SelectTriggerProps } from 'reka-ui'
import { SelectIcon, SelectTrigger, useForwardProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = withDefaults(
  defineProps<
    SelectTriggerProps & {
      class?: HTMLAttributes['class']
      size?: 'sm' | 'default'
    }
  >(),
  { size: 'default' },
)

const delegatedProps = reactiveOmit(props, 'class', 'size')
const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectTrigger
    data-slot="select-trigger"
    :data-size="size"
    v-bind="forwardedProps"
    :class="
      cn(
        'flex w-full items-center justify-between gap-2 rounded-lg border bg-white dark:bg-gray-800 px-3.5 text-sm/tight font-normal whitespace-nowrap shadow-xs outline-none',
        'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'size-default:h-8.75 size-sm:h-7 select-value:truncate',
        props.class,
      )
    "
  >
    <slot />
    <SelectIcon as-child>
      <ChevronDown class="shrink-0" />
    </SelectIcon>
  </SelectTrigger>
</template>
