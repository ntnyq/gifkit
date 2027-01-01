<script setup lang="ts">
import type { GifDecodedFrame } from '@ntnyq/gifkit/decode'
import { watchEffect, ref } from 'vue'

const props = defineProps<{
  image: ImageData | GifDecodedFrame
}>()
const canvas = ref<HTMLCanvasElement>()

watchEffect(() => {
  const el = canvas.value

  if (!el) {
    return
  }

  const { image } = props

  if (el.width !== image.width || el.height !== image.height) {
    el.width = image.width
    el.height = image.height
  }

  el.getContext('2d')!.putImageData(
    'pixels' in image
      ? new ImageData(image.pixels, image.width, image.height)
      : image,
    0,
    0,
  )
})
</script>
<template>
  <canvas
    ref="canvas"
    class="block image-pixelated"
  />
</template>
