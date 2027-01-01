<script setup lang="ts">
import { Check } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import type {
  DropdownMenuRadioItemEmits,
  DropdownMenuRadioItemProps,
} from 'reka-ui'
import {
  DropdownMenuItemIndicator,
  DropdownMenuRadioItem,
  useForwardPropsEmits,
} from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<
  DropdownMenuRadioItemProps & { class?: HTMLAttributes['class'] }
>()

const emits = defineEmits<DropdownMenuRadioItemEmits>()

const delegatedProps = reactiveOmit(props, 'class')

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DropdownMenuRadioItem
    data-slot="dropdown-menu-radio-item"
    v-bind="forwarded"
    :class="
      cn(
        'relative flex cursor-pointer items-center gap-2 rounded-md py-2 pl-3 pr-8 text-sm outline-hidden select-none',
        'icon:pointer-events-none icon:shrink-0 unsized-icon:size-4',
        'focus:bg-gray-50 dark:focus:bg-gray-700/50',
        'data-disabled:pointer-events-none data-disabled:opacity-50',
        'state-checked:bg-indigo-50 dark:state-checked:bg-indigo-500/20 state-checked:text-indigo-600 dark:state-checked:text-indigo-300',
        props.class,
      )
    "
  >
    <span
      class="pointer-events-none absolute right-3 flex size-3.5 items-center justify-center"
    >
      <DropdownMenuItemIndicator>
        <slot name="indicator-icon">
          <Check class="size-4" />
        </slot>
      </DropdownMenuItemIndicator>
    </span>
    <slot />
  </DropdownMenuRadioItem>
</template>
