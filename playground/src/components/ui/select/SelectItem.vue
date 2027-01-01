<script setup lang="ts">
import { Check } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import type { SelectItemProps } from 'reka-ui'
import {
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useForwardProps,
} from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<
  SelectItemProps & { class?: HTMLAttributes['class'] }
>()

const delegatedProps = reactiveOmit(props, 'class')

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectItem
    data-slot="select-item"
    v-bind="forwardedProps"
    :class="
      cn(
        'relative flex w-full cursor-pointer items-center gap-2 rounded-sm py-2 pr-8 pl-3 text-sm/tight outline-hidden select-none select-item-content',
        'uncolored-icon:text-gray-500 dark:uncolored-icon:text-gray-400 icon:pointer-events-none icon:shrink-0 unsized-icon:size-4',
        'focus:bg-gray-50 dark:focus:bg-gray-700/50',
        'data-disabled:pointer-events-none data-disabled:opacity-50',
        'state-checked:bg-indigo-50 dark:state-checked:bg-indigo-500/20 state-checked:text-indigo-600 dark:state-checked:text-indigo-300',
        props.class,
      )
    "
  >
    <span class="absolute right-2 flex size-3.5 items-center justify-center">
      <SelectItemIndicator>
        <slot name="indicator-icon">
          <Check class="size-4" />
        </slot>
      </SelectItemIndicator>
    </span>

    <SelectItemText>
      <slot />
    </SelectItemText>
  </SelectItem>
</template>
