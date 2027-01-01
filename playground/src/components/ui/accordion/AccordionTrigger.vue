<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import type { AccordionTriggerProps } from 'reka-ui'
import { AccordionHeader, AccordionTrigger } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<
  AccordionTriggerProps & { class?: HTMLAttributes['class'] }
>()

const delegatedProps = reactiveOmit(props, 'class')
</script>

<template>
  <AccordionHeader class="flex">
    <AccordionTrigger
      data-slot="accordion-trigger"
      v-bind="delegatedProps"
      :class="
        cn(
          'flex flex-1 items-center justify-between rounded-lg p-1.75 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 transition-colors outline-none',
          'hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-gray-50 dark:hover:bg-gray-700/50',
          'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
          'disabled:pointer-events-none disabled:opacity-50',
          'state-closed:child-icon:-rotate-90',
          props.class,
        )
      "
    >
      <slot />
      <slot name="icon">
        <ChevronDown
          class="text-gray-500 dark:text-gray-400 pointer-events-none size-3.5 shrink-0 transition-transform duration-200"
        />
      </slot>
    </AccordionTrigger>
  </AccordionHeader>
</template>
