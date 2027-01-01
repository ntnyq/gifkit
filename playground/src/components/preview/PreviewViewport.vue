<script setup lang="ts">
import type { GifDecodedFrame, GifRect } from '@ntnyq/gifkit/decode'
import { computed, useId } from 'vue'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import { frameRegion, previewAspect } from '@/utils/preview'

const props = defineProps<{
  image: ImageData | GifDecodedFrame
  patch?: GifDecodedFrame
  outline?: GifRect
  original?: ImageData
  split?: number
  background: string
  fullscreen: boolean
}>()
const id = useId()
const region = computed(() => frameRegion(props.patch?.rect ?? props.image))
const divider = computed(() =>
  props.split === undefined ? undefined : props.split + '%',
)
</script>

<template>
  <div
    class="relative mx-auto w-fit max-w-full overflow-hidden rounded-md focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-indigo-400"
  >
    <!-- The intrinsic width lets the wrapper shrink when the height limit applies. -->
    <svg
      width="100vw"
      :viewBox="`0 0 ${image.width} ${image.height}`"
      class="size-auto max-w-full"
      :class="[
        previewAspect(image),
        fullscreen ? 'max-h-screen' : 'max-h-preview',
        !background && 'checkerboard-5 bg-white text-neutral-200/70',
      ]"
    >
      <defs v-if="divider">
        <clipPath :id="`${id}-original`">
          <rect
            :width="divider"
            height="100%"
          />
        </clipPath>
        <clipPath :id="`${id}-gif`">
          <rect
            :x="divider"
            width="100%"
            height="100%"
          />
        </clipPath>
      </defs>
      <rect
        v-if="background"
        width="100%"
        height="100%"
        :fill="background"
      />
      <foreignObject
        v-bind="region"
        :clip-path="divider ? `url(#${id}-gif)` : undefined"
      >
        <FrameCanvas :image="patch ?? image" />
      </foreignObject>
      <foreignObject
        v-if="original && divider"
        width="100%"
        height="100%"
        :clip-path="`url(#${id}-original)`"
      >
        <FrameCanvas :image="original" />
      </foreignObject>
      <!-- Keep the inner half of the stroke, including at the canvas edges. -->
      <rect
        v-if="outline"
        v-bind="frameRegion(outline)"
        clip-path="inset(0) fill-box"
        vector-effect="non-scaling-stroke"
        class="fill-none stroke-lime-300 stroke-4"
      />
    </svg>
    <svg
      v-if="divider"
      class="pointer-events-none absolute inset-0 size-full"
      aria-hidden="true"
    >
      <svg
        :x="divider"
        class="size-full overflow-visible"
      >
        <line
          x1="1"
          x2="1"
          y2="100%"
          class="stroke-white stroke-2"
        />
        <text
          x="2"
          y="50%"
          dominant-baseline="central"
          class="fill-white text-2xl text-shadow-md text-shadow-black/60"
        >
          ↔
        </text>
      </svg>
    </svg>
    <slot />
  </div>
</template>
