<script setup lang="ts">
import { ChevronDownIcon } from '@lucide/vue'
import { reactiveOmit, useVModel } from '@vueuse/core'
import type { AcceptableValue } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

defineOptions({
  inheritAttrs: false,
})

const props = defineProps<{
  modelValue?: AcceptableValue | AcceptableValue[]
  class?: HTMLAttributes['class']
}>()

const emit = defineEmits<{
  'update:modelValue': [value: AcceptableValue]
}>()

const modelValue = useVModel(props, 'modelValue', emit, {
  passive: true,
  defaultValue: '',
})

const delegatedProps = reactiveOmit(props, 'class', 'modelValue')
</script>

<template>
  <div
    class="group/native-select relative w-full has-disabled-select:opacity-50"
    data-slot="native-select-wrapper"
  >
    <select
      v-bind="{ ...$attrs, ...delegatedProps }"
      v-model="modelValue"
      data-slot="native-select"
      :class="
        cn(
          'h-8 w-full min-w-0 appearance-none rounded-md border bg-transparent px-3 py-1.5 pr-9 text-sm shadow-xs transition outline-none',
          'border-gray-300 dark:border-gray-500 dark:bg-gray-500/30 dark:hover:bg-gray-500/50',
          'placeholder:text-gray-600 dark:placeholder:text-gray-300 selection:bg-indigo-600 dark:selection:bg-indigo-500 selection:text-white',
          'disabled:pointer-events-none disabled:cursor-not-allowed',
          'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
          'aria-invalid:ring-red-600/20 dark:aria-invalid:ring-red-400/40 aria-invalid:border-red-700 dark:aria-invalid:border-red-400',
          props.class,
        )
      "
    >
      <slot />
    </select>
    <ChevronDownIcon
      class="text-gray-500 dark:text-gray-400 pointer-events-none absolute top-1/2 right-3.5 size-3.5 -translate-y-1/2 opacity-50 select-none"
      aria-hidden="true"
      data-slot="native-select-icon"
    />
  </div>
</template>
