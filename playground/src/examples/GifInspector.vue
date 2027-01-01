<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Hint from '@/components/common/Hint.vue'
import { useSettings } from './settings'

const { t } = useI18n()
const {
  studio: { result, frame },
} = useSettings()
</script>
<template>
  <template v-if="result && frame">
    <div
      v-for="(value, key) in {
        [t('inspect.format')]: 'GIF' + result.info.version,
        [t('inspect.loop')]:
          result.info.loop === 0
            ? t('inspect.infinite')
            : result.info.loop === 'once'
              ? t('inspect.once')
              : result.info.loop,
        [t('inspect.delay')]: frame.delayMs + ' ms',
        [t('inspect.disposal')]: t('disposal.' + frame.disposal),
        [t('inspect.offset')]: frame.rect.left + ', ' + frame.rect.top,
        [t('view.patch')]: frame.rect.width + ' × ' + frame.rect.height,
        [t('inspect.interlaced')]: frame.interlaced
          ? t('inspect.yes')
          : t('inspect.no'),
      }"
      :key="key"
      class="flex items-center justify-between gap-2.25"
    >
      {{ key }}<b>{{ value }}</b>
    </div>
    <div v-if="result.info.globalPalette">
      {{ t('inspect.palette') }}
      <div class="grid grid-cols-16 mt-3">
        <Hint
          v-for="(hex, i) in result.palette"
          :key="i"
          :text="hex"
        >
          <svg
            viewBox="0 0 1 1"
            class="h-auto w-full"
            aria-hidden="true"
          >
            <rect
              width="1"
              height="1"
              :fill="hex"
            />
          </svg>
        </Hint>
      </div>
    </div>
    <p class="font-normal leading-relaxed text-gray-500 dark:text-gray-400">
      {{ t('inspect.help') }}
    </p>
  </template>
</template>
