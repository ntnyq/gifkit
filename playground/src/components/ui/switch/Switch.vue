<script setup lang="ts">
import { reactiveOmit } from '@vueuse/core'
import type { SwitchRootEmits, SwitchRootProps } from 'reka-ui'
import { SwitchRoot, SwitchThumb, useForwardPropsEmits } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<
  SwitchRootProps & { class?: HTMLAttributes['class'] }
>()

const emit = defineEmits<SwitchRootEmits>()

const rootProps = reactiveOmit(props, 'class')

const bindings = useForwardPropsEmits(rootProps, emit)
</script>

<template>
  <SwitchRoot
    v-slot="slotProps"
    data-slot="switch"
    v-bind="bindings"
    :class="
      cn(
        'peer inline-flex h-4 w-7 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none',
        'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'state-checked:bg-indigo-600 dark:state-checked:bg-indigo-500 state-unchecked:bg-gray-300 dark:state-unchecked:bg-gray-500/80',
        props.class,
      )
    "
  >
    <SwitchThumb
      data-slot="switch-thumb"
      class="pointer-events-none block size-3.5 rounded-full bg-white ring-0 transition-transform state-checked:translate-x-3 state-unchecked:translate-x-0"
    >
      <slot
        name="thumb"
        v-bind="slotProps"
      />
    </SwitchThumb>
  </SwitchRoot>
</template>
