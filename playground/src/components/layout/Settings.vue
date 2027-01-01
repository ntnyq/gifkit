<script setup lang="ts">
import { RotateCcw, SlidersHorizontal, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import IconButton from '@/components/common/IconButton.vue'
import { provideSettings, type SettingsContext } from '@/examples/settings'

const props = defineProps<SettingsContext>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { example, capabilities, resetSettings } = props.studio

provideSettings(props)
</script>
<template>
  <aside
    id="settings"
    aria-labelledby="settings-title"
    data-slot="settings-drawer"
    class="h-2/5 shrink-0 overflow-hidden bg-white dark:bg-gray-800 tablet:h-full tablet:w-90"
  >
    <div
      class="flex h-full flex-col max-tablet:border-t tablet:w-90 tablet:border-l"
    >
      <div
        class="flex h-12 shrink-0 items-center gap-2 border-b px-4 tablet:h-15 tablet:px-5"
      >
        <h2
          id="settings-title"
          class="mr-auto flex items-center gap-2 text-base font-semibold"
        >
          <SlidersHorizontal />{{
            t(capabilities.isInspector ? 'inspect.title' : 'settings.title')
          }}
        </h2>
        <IconButton
          :label="t('settings.reset')"
          @click="resetSettings(controls)"
        >
          <RotateCcw />
        </IconButton>
        <IconButton
          :label="t('code.close')"
          @click="emit('close')"
        >
          <X />
        </IconButton>
      </div>
      <div
        :key="example.name"
        class="flex min-h-0 flex-1 flex-col gap-4 overflow-auto overscroll-contain p-4 font-medium tablet:gap-6 tablet:p-6 [&>*]:shrink-0"
      >
        <component :is="example.settings" />
      </div>
    </div>
  </aside>
</template>
