<script setup lang="ts">
import { ArrowLeft, ArrowRight, Copy, Trash2, Download } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import Hint from '@/components/common/Hint.vue'
import IconButton from '@/components/common/IconButton.vue'
import IntegerField from '@/components/fields/IntegerField.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { CardDescription, CardFooter } from '@/components/ui/card'
import { DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Spinner } from '@/components/ui/spinner'
import type { Studio } from '@/composables/useStudio'
import { useTimeline } from '@/composables/useTimeline'
import { LIMITS } from '@/config/query'
import type { Controls } from '@/types/studio'
import FrameThumbnail from './FrameThumbnail.vue'

const props = defineProps<{
  studio: Studio
  controls: Controls
}>()
const { t } = useI18n()
const {
  activeIndex,
  isEditor,
  isSheet,
  source,
  sheet,
  timeline,
  isLoading,
  frameError,
  preview,
  selectFrame,
  editFrame,
  moveFrame,
  startDrag,
  endDrag,
  dropFrame,
  setDelay,
  importFiles,
  exportSheet,
  exportFrame,
} = useTimeline(props.studio, props.controls)

defineExpose({ importFiles })
</script>
<template>
  <div
    v-if="isLoading"
    role="status"
    class="flex items-center gap-2"
  >
    <Spinner />{{ t('view.processing') }}
  </div>
  <Alert
    v-if="frameError"
    variant="destructive"
    class="mt-4"
  >
    <AlertDescription>{{ t(frameError) }}</AlertDescription>
  </Alert>
  <DialogContent
    :close-label="t('code.close')"
    :aria-describedby="undefined"
    class="grid-cols-1 max-h-[92dvh] overflow-auto sm:max-w-220 max-xs:p-4"
  >
    <DialogTitle>{{ t(studio.example.value.label) }}</DialogTitle>
    <template v-if="isSheet">
      <div class="flex items-center justify-between gap-2.25 flex-wrap">
        <IntegerField
          v-for="key in (sheet
            ? ['columns', 'rows', 'gap', 'count']
            : ['columns', 'gap']) as ('columns' | 'rows' | 'gap' | 'count')[]"
          :key="key"
          v-model="controls[key]"
          :label="t('sheet.' + key)"
          v-bind="LIMITS[key]"
        />
      </div>
      <CardDescription>{{
        t(sheet ? 'sheet.slice' : 'sheet.help')
      }}</CardDescription>
      <template v-if="preview">
        <FrameCanvas
          :image="preview"
          class="max-h-75 w-full checkerboard-4.5 bg-white object-contain text-gray-100 dark:bg-gray-800 dark:text-gray-700"
        />
        <CardFooter>
          <span>{{ preview.width }} × {{ preview.height }}</span>
          <ButtonGroup>
            <Button
              variant="outline"
              @click="exportSheet(false)"
            >
              <Download />PNG</Button
            ><Button
              variant="outline"
              @click="exportSheet(true)"
            >
              <Download />JSON
            </Button>
          </ButtonGroup>
        </CardFooter>
      </template>
    </template>
    <template v-else>
      <ScrollArea class="min-w-0">
        <div class="flex gap-2 px-0.5 pt-0.75 pb-2">
          <Button
            variant="ghost"
            class="block h-auto w-25 flex-none border p-1 text-2xs whitespace-normal tabular-nums aria-pressed:bg-indigo-50 dark:aria-pressed:bg-indigo-500/20 aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-solid aria-pressed:outline-indigo-600 dark:aria-pressed:outline-indigo-300 max-xs:px-1"
            v-for="(entry, i) in timeline"
            :key="i"
            draggable="true"
            :aria-pressed="activeIndex === i"
            @dragstart="startDrag($event.dataTransfer, i)"
            @dragend="endDrag"
            @dragover.prevent
            @drop.stop.prevent="dropFrame($event.dataTransfer, i)"
            @click="selectFrame(i)"
          >
            <FrameThumbnail :image="source[entry.id]!.image" />
            <span>{{ i + 1 }} · {{ entry.delay }} ms</span>
          </Button>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      <div class="flex items-center justify-between gap-2.25 flex-wrap">
        <ButtonGroup>
          <IconButton
            v-for="(icon, action) in {
              left: ArrowLeft,
              right: ArrowRight,
              duplicate: Copy,
              delete: Trash2,
            }"
            :key="action"
            variant="outline"
            :disabled="
              action === 'left'
                ? activeIndex === 0
                : action === 'right'
                  ? activeIndex === timeline.length - 1
                  : action === 'delete'
                    ? timeline.length === 1
                    : timeline.length >= LIMITS.count.max
            "
            :label="t('edit.' + action)"
            @click="
              action === 'left'
                ? moveFrame(activeIndex, activeIndex - 1)
                : action === 'right'
                  ? moveFrame(activeIndex, activeIndex + 1)
                  : editFrame(action)
            "
          >
            <component :is="icon" />
          </IconButton>
          <Hint :text="t('settings.export')">
            <Button
              variant="outline"
              :aria-label="t('settings.export')"
              @click="exportFrame"
            >
              <Download /> PNG
            </Button>
          </Hint>
        </ButtonGroup>
        <IntegerField
          :label="t('inspect.delay') + ' (ms)'"
          :model-value="timeline[activeIndex]!.delay"
          v-bind="LIMITS.delay"
          :step="10"
          @update:model-value="setDelay($event, false)"
        />
        <Button
          variant="outline"
          @click="setDelay(timeline[activeIndex]!.delay, true)"
        >
          {{ t('edit.all') }}
        </Button>
      </div>
      <div
        v-if="isEditor"
        class="flex gap-4 flex-wrap"
      >
        <IntegerField
          v-model="controls.from"
          :label="t('edit.first')"
          :min="LIMITS.from.min"
          :max="timeline.length"
        />
        <IntegerField
          :label="t('edit.last')"
          :model-value="controls.to || timeline.length"
          :min="controls.from"
          :max="timeline.length"
          @update:model-value="controls.to = $event"
        />
      </div>
    </template>
    <Alert
      v-if="frameError"
      variant="destructive"
    >
      <AlertDescription>{{ t(frameError) }}</AlertDescription>
    </Alert>
  </DialogContent>
</template>
