<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import GifStats from '@/components/analysis/GifStats.vue'
import FrameTools from '@/components/editor/FrameTools.vue'
import VideoClip from '@/components/editor/VideoClip.vue'
import Preview from '@/components/preview/Preview.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useFileImport } from '@/composables/useFileImport'
import type { Studio } from '@/composables/useStudio'
import type { Controls } from '@/types/studio'

const props = defineProps<{
  studio: Studio
  controls: Controls
}>()
const { t } = useI18n()
const { capabilities, sourceKey, result, message, durationMs } = props.studio
const frameTools = useTemplateRef<InstanceType<typeof FrameTools>>('frameTools')
const { chooseFiles, importFiles } = useFileImport(props.studio, files =>
  frameTools.value?.importFiles(files),
)

defineExpose({ chooseFiles, importFiles })
</script>
<template>
  <main
    :key="studio.job.mode"
    class="min-h-0 min-w-0 flex-1 overflow-auto [container-type:size]"
  >
    <div
      class="mx-auto flex h-full max-w-300 flex-col px-3 pb-3 tablet:pb-4.5 tablet:px-gutter [&>*]:shrink-0"
    >
      <FrameTools
        v-if="capabilities.canEdit"
        :key="sourceKey"
        ref="frameTools"
        :studio="studio"
        :controls="controls"
      />
      <VideoClip
        :controls="controls"
        v-if="capabilities.isVideo"
        :key="sourceKey"
        :studio="studio"
      />
      <Preview
        v-if="!capabilities.requiresClip || result"
        :studio="studio"
        :controls="controls"
      />
      <Alert
        v-if="message"
        variant="destructive"
        class="mt-4"
      >
        <AlertDescription>
          {{ message.startsWith('error.') ? t(message) : t('error.encode') }}
        </AlertDescription>
      </Alert>
      <GifStats
        class="gif-stats"
        v-if="result"
        :result="result"
        :duration-ms="durationMs"
        :inspector="capabilities.isInspector"
      />
    </div>
  </main>
</template>

<style scoped>
@container (height < 400px) {
  .gif-stats {
    display: none;
  }
}
</style>
