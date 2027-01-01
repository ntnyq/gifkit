<script setup lang="ts">
import { CodeXml, Copy } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Hint from '@/components/common/Hint.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { GifResult } from '@/types/studio'

const { t } = useI18n()
const props = defineProps<{
  result: GifResult
  index: number
  variant: number
  inspector: boolean
  workerCount?: number
  patch: boolean
}>()
const emit = defineEmits<{ open: [] }>()
const { copy, copied } = useClipboard()
const highlight = shallowRef<typeof import('@/utils/highlight').highlight>()

async function onOpen(open: boolean) {
  if (!open) {
    return
  }

  emit('open')

  try {
    highlight.value = (await import('@/utils/highlight')).highlight
  } catch {
    // Keep the plain text example available if the chunk fails to load.
  }
}

const code = computed(() => {
  if (props.inspector) {
    return `import { decodeGifFrame, readGifInfo } from '@ntnyq/gifkit/decode'

// bytes: GIF file as Uint8Array
const info = readGifInfo(bytes)
const frame = decodeGifFrame(bytes, ${props.index}, {
  mode: '${props.patch ? 'patch' : 'composited'}',
})`
  }

  const options = JSON.stringify(
    props.result.options,
    (_, value) => (value instanceof Uint8Array ? Array.from(value) : value),
    2,
  )

  const key = props.result.comparisons[props.variant]?.key

  if (key?.startsWith('disposal.')) {
    return `import { encodeGif } from '@ntnyq/gifkit'

// background: full RGBA frame, patches: indexed frames with rect and palette
const bytes = encodeGif([
  { ...background, disposal: 'keep' },
  ...patches.map(frame => ({
    ...frame,
    disposal: '${key.slice(9)}' as const,
  })),
], ${options})`
  }

  let imports = "import { encodeGif } from '@ntnyq/gifkit'"
  let call = `encodeGif(frames, ${options.replace(/"colors": \[([^\]]+)\]/, (_, values: string) => '"colors": Uint8Array.of(' + values.replaceAll(/\s/g, '') + ')')})`

  if (props.workerCount) {
    imports = `import { encodeGifInWorker } from '@ntnyq/gifkit/worker'
import GifWorker from '@ntnyq/gifkit/worker/entry?worker'`
    call = `await encodeGifInWorker(frames, {
  ...${options},
  createWorker: () => new GifWorker(),
  workerCount: ${props.workerCount},
})`
  } else if (key === 'strategy.global') {
    imports += "\nimport { quantizeGifPalette } from '@ntnyq/gifkit/palette'"
    call = `encodeGif(frames, {
  ...${options},
  globalPalette: quantizeGifPalette(frames.map(f => f.pixels), { maxColors: ${props.result.options?.maxColors} }),
})`
  } else if (key === 'strategy.shared' || key === 'strategy.hybrid') {
    imports = "import { encodeGifTwoPass } from '@ntnyq/gifkit'"
    const { width, height, loop, maxColors, colorDither } =
      props.result.options!

    call = `encodeGifTwoPass(() => frames, ${JSON.stringify({ width, height, loop, maxColors, colorDither, paletteStrategy: key.slice(9) }, null, 2)})`
  }

  return `${imports}

// images: ImageData[] from the source animation
const delays = [${props.result.frames.map(frame => frame.delayMs).join(', ')}]
const frames = images.map((image, i) => ({
  pixels: image.data,
  delayMs: delays[i],
}))
const bytes = ${call}`
})
const html = computed(() => highlight.value?.(code.value))
</script>
<template>
  <Dialog @update:open="onOpen">
    <Hint :text="t('code.view')">
      <DialogTrigger as-child>
        <Button
          variant="ghost"
          size="icon"
          :aria-label="t('code.view')"
        >
          <CodeXml />
        </Button>
      </DialogTrigger>
    </Hint>
    <DialogContent
      :close-label="t('code.close')"
      class="max-h-[92dvh] overflow-auto sm:max-w-180 grid-cols-1"
    >
      <DialogHeader>
        <DialogTitle>TypeScript</DialogTitle>
        <DialogDescription class="sr-only">{{
          t('code.example')
        }}</DialogDescription>
      </DialogHeader>
      <div
        class="max-h-code min-w-0 overflow-auto rounded-lg bg-gray-50 dark:bg-gray-900 p-4 text-xs/5"
      >
        <div
          v-if="html"
          v-html="html"
        />
        <pre v-else><code>{{ code }}</code></pre>
      </div>
      <DialogFooter>
        <Button
          variant="outline"
          @click="copy(code)"
        >
          <Copy />{{ copied ? t('code.copied') : t('code.copy') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
<style scoped>
:deep(.shiki) {
  background-color: transparent !important;
}
:global(.dark .shiki span) {
  color: var(--shiki-dark) !important;
}
</style>
