<script setup lang="ts">
import { useElementVisibility } from '@vueuse/core'
import { ref } from 'vue'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import { thumbnail } from '@/gif/frames'

defineProps<{ image: ImageData }>()
const container = ref<HTMLElement>()
const visible = useElementVisibility(container)
</script>
<template>
  <span
    ref="container"
    class="mb-1.25 block h-13.75 overflow-hidden rounded-sm bg-gray-100 dark:bg-gray-700"
  >
    <FrameCanvas
      v-if="visible"
      :image="thumbnail(image)"
      class="size-full object-contain"
    />
  </span>
</template>
