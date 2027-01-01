<script setup lang="ts">
import { Button, type ButtonVariants } from '@/components/ui/button'
import Hint from './Hint.vue'

defineOptions({ inheritAttrs: false })
defineProps<{
  label: string
  variant?: ButtonVariants['variant']
}>()
</script>

<template>
  <Hint :text="label">
    <Button
      :variant="variant ?? 'ghost'"
      size="icon"
      :aria-label="label"
      v-bind="$attrs"
    >
      <slot />
    </Button>
  </Hint>
</template>
