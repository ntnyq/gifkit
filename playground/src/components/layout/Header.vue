<script setup lang="ts">
import { PanelLeftClose, PanelLeftOpen } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import IconButton from '@/components/common/IconButton.vue'
import Toolbar from '@/components/layout/Toolbar.vue'
import { Separator } from '@/components/ui/separator'
import type { SettingsContext } from '@/examples/settings'
import WorkspaceHeader from './WorkspaceHeader.vue'

defineProps<SettingsContext>()
defineEmits<{ import: [] }>()
const settingsOpen = defineModel<boolean>('settingsOpen', { required: true })
const collapsed = defineModel<boolean>('collapsed', { required: true })
const { t } = useI18n()
</script>
<template>
  <header
    class="flex shrink-0 flex-wrap items-center justify-between border-b bg-white dark:bg-gray-800 tablet:pr-4"
  >
    <div
      class="flex h-13 items-center gap-2 px-4 tablet:h-15 desktop:w-(--sidebar-width) desktop:border-r"
      :class="collapsed ? 'desktop:justify-center' : 'desktop:px-6'"
    >
      <img
        src="/gifkit.svg"
        alt=""
        class="w-7"
      />
      <strong
        class="text-xl tracking-tighter"
        :class="collapsed && 'desktop:sr-only'"
        >gifkit</strong
      >
      <span
        :class="collapsed && 'desktop:hidden'"
        class="text-gray-500 dark:text-gray-400 tablet:max-desktop:hidden max-2xs:hidden"
        >Playground</span
      >
    </div>
    <div class="hidden desktop:flex items-center gap-4 pl-4">
      <IconButton
        :label="
          t(collapsed ? 'header.expandSidebar' : 'header.collapseSidebar')
        "
        :aria-expanded="!collapsed"
        aria-controls="sidebar"
        @click="collapsed = !collapsed"
      >
        <PanelLeftOpen v-if="collapsed" />
        <PanelLeftClose v-else />
      </IconButton>
      <Separator
        orientation="vertical"
        class="vertical:h-5"
      />
    </div>
    <WorkspaceHeader
      v-model:settings-open="settingsOpen"
      :studio="studio"
      :controls="controls"
      @import="$emit('import')"
    />
    <Toolbar class="max-tablet:mr-2 tablet:border-l tablet:pl-3" />
  </header>
</template>
