<script setup lang="ts">
import { reactiveOmit } from '@vueuse/core'
import type { TabsTriggerProps } from 'reka-ui'
import { TabsTrigger, useForwardProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<
  TabsTriggerProps & { class?: HTMLAttributes['class'] }
>()

const delegatedProps = reactiveOmit(props, 'class')

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <TabsTrigger
    data-slot="tabs-trigger"
    :class="
      cn(
        'rounded-md px-3.75 py-1.5 text-sm/tight font-medium whitespace-nowrap transition-colors outline-none',
        'hover:text-indigo-600 dark:hover:text-indigo-300',
        'focus-visible:ring-indigo-400/50 focus-visible:ring-3',
        'disabled:opacity-50',
        'state-active:bg-white dark:state-active:bg-gray-800 state-active:text-indigo-600 dark:state-active:text-indigo-300 state-active:shadow-sm',
        'max-tablet:px-2.5 max-tablet:py-1.25 max-2xs:px-1.5 max-2xs:text-xs',
        props.class,
      )
    "
    v-bind="forwardedProps"
  >
    <slot />
  </TabsTrigger>
</template>
