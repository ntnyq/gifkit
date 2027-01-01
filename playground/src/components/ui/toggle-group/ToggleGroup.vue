<script setup lang="ts">
import { reactiveOmit, reactivePick } from '@vueuse/core'
import type { VariantProps } from 'class-variance-authority'
import type { ToggleGroupRootEmits, ToggleGroupRootProps } from 'reka-ui'
import { ToggleGroupRoot, useForwardPropsEmits } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { provide } from 'vue'
import type { toggleVariants } from '@/components/ui/toggle'
import { cn } from '@/utils/cn'

type ToggleGroupVariants = VariantProps<typeof toggleVariants>

const props = withDefaults(
  defineProps<
    ToggleGroupRootProps & {
      class?: HTMLAttributes['class']
      variant?: ToggleGroupVariants['variant']
      size?: ToggleGroupVariants['size']
      spacing?: 0 | 2
    }
  >(),
  {
    spacing: 0,
  },
)

const emits = defineEmits<ToggleGroupRootEmits>()

provide('toggleGroup', reactivePick(props, 'variant', 'size', 'spacing'))

const delegatedProps = reactiveOmit(
  props,
  'class',
  'size',
  'variant',
  'spacing',
)
const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <ToggleGroupRoot
    v-slot="slotProps"
    data-slot="toggle-group"
    :data-size="size"
    :data-variant="variant"
    :data-spacing="spacing"
    v-bind="forwarded"
    :class="
      cn(
        'group/toggle-group flex w-fit items-center rounded-md spacing-zero:variant-outline:shadow-xs',
        spacing === 0 ? 'gap-0' : 'gap-2',
        props.class,
      )
    "
  >
    <slot v-bind="slotProps" />
  </ToggleGroupRoot>
</template>
