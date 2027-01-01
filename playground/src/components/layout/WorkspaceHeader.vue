<script setup lang="ts">
import {
  CheckCheck,
  Link2,
  Upload,
  Download,
  ChevronRight,
  SlidersHorizontal,
} from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Benchmark from '@/components/analysis/Benchmark.vue'
import Hint from '@/components/common/Hint.vue'
import IconButton from '@/components/common/IconButton.vue'
import DialogCode from '@/components/layout/DialogCode.vue'
import { Button } from '@/components/ui/button'
import { DialogTrigger } from '@/components/ui/dialog'
import type { Studio } from '@/composables/useStudio'
import { SCENE_KEYS } from '@/i18n/labels'
import type { Controls } from '@/types/studio'

const props = defineProps<{
  studio: Studio
  controls: Controls
}>()
const settingsOpen = defineModel<boolean>('settingsOpen', { required: true })
const { t } = useI18n()
const { copy, copied } = useClipboard()

defineEmits<{ import: [] }>()
const {
  example,
  isBusy,
  download,
  job,
  filename,
  result,
  index,
  capabilities,
  patch,
  isPlaying,
} = props.studio

const importLabel = computed(() => {
  const { editor, isVideo } = capabilities.value

  if (editor) {
    return t(
      { gif: 'edit.gif', sequence: 'edit.add', sheet: 'sheet.import' }[editor],
    )
  }

  return t(isVideo ? 'video.choose' : 'nav.import')
})

function copyLink() {
  copy(location.href)
}
</script>
<template>
  <div
    class="flex min-w-0 items-center justify-between gap-2 px-3 max-tablet:order-last max-tablet:w-full max-tablet:border-t max-tablet:py-1.5 tablet:flex-1 desktop:px-6"
  >
    <h1 class="flex min-w-0 items-center gap-2 font-semibold">
      <span
        class="hidden desktop:block text-gray-500 dark:text-gray-400 font-medium shrink-0"
        >{{ t(example.label) }}</span
      >
      <ChevronRight class="hidden desktop:block size-4 text-gray-400" />
      <span class="truncate">{{ filename || t(SCENE_KEYS[job.scene]) }}</span>
    </h1>
    <div class="flex items-center gap-1 max-xs:gap-0">
      <IconButton
        :label="importLabel"
        @click="$emit('import')"
      >
        <Upload />
      </IconButton>
      <IconButton
        :label="t(copied ? 'edit.copied' : 'edit.share')"
        @click="copyLink"
      >
        <CheckCheck v-if="copied" /><Link2 v-else />
      </IconButton>
      <Hint
        v-if="capabilities.canEdit"
        :text="t(example.label)"
      >
        <DialogTrigger as-child>
          <Button
            size="icon"
            variant="ghost"
            :aria-label="t(example.label)"
          >
            <component :is="example.icon" />
          </Button>
        </DialogTrigger>
      </Hint>
      <DialogCode
        v-if="result"
        :variant="controls.variant"
        :result="result"
        :index="index"
        :inspector="capabilities.isInspector"
        :worker-count="capabilities.isBenchmark ? controls.workers : undefined"
        :patch="!!patch"
        @open="isPlaying = false"
      />
      <Benchmark
        v-if="capabilities.isBenchmark && result && !isBusy"
        v-model:workers="controls.workers"
        :result="result"
      />
      <IconButton
        id="settings-toggle"
        aria-controls="settings"
        :aria-expanded="settingsOpen"
        :label="
          t(capabilities.isInspector ? 'inspect.title' : 'settings.title')
        "
        class="aria-expanded:bg-indigo-50 aria-expanded:text-indigo-600 dark:aria-expanded:bg-indigo-500/20 dark:aria-expanded:text-indigo-300"
        @click="settingsOpen = !settingsOpen"
      >
        <SlidersHorizontal />
      </IconButton>
      <IconButton
        variant="default"
        class="ml-1"
        :disabled="isBusy || !result"
        :label="
          capabilities.isInspector
            ? t('settings.export')
            : t('settings.download')
        "
        @click="download"
      >
        <Download />
      </IconButton>
    </div>
  </div>
</template>
