<script setup lang="ts">
import { reactiveOmit } from '@vueuse/core'
import type { TabsListProps } from 'reka-ui'
import { TabsList } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/utils/cn'

const props = defineProps<TabsListProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = reactiveOmit(props, 'class')
</script>

<template>
  <TabsList
    data-slot="tabs-list"
    v-bind="delegatedProps"
    :class="
      cn(
        'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 inline-flex w-fit items-center justify-center rounded-lg p-0.75',
        props.class,
      )
    "
  >
    <slot />
  </TabsList>
</template>
