<script setup lang="ts">
import { useVModel } from '@vueuse/core'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<{
  defaultValue?: string | number
  modelValue?: string | number
  class?: HTMLAttributes['class']
}>()

const emits = defineEmits<{
  (e: 'update:modelValue', payload: string | number): void
}>()

const modelValue = useVModel(props, 'modelValue', emits, {
  passive: true,
  defaultValue: props.defaultValue,
})
</script>

<template>
  <input
    v-model="modelValue"
    data-slot="input"
    :class="
      cn(
        'h-8 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition outline-none md:text-sm',
        'border-gray-300 dark:border-gray-500 dark:bg-gray-500/30',
        'file:text-gray-800 dark:file:text-gray-100 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        'placeholder:text-gray-600 dark:placeholder:text-gray-300 selection:bg-indigo-600 dark:selection:bg-indigo-500 selection:text-white',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
        'aria-invalid:ring-red-600/20 dark:aria-invalid:ring-red-400/40 aria-invalid:border-red-700 dark:aria-invalid:border-red-400',
        props.class,
      )
    "
  />
</template>
