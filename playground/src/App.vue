<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { ref, useTemplateRef, watch } from 'vue'
import Header from '@/components/layout/Header.vue'
import Settings from '@/components/layout/Settings.vue'
import Sidebar from '@/components/layout/Sidebar.vue'
import Workspace from '@/components/layout/Workspace.vue'
import { Dialog as FrameToolsDialog } from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useRouteSync } from '@/composables/useRouteSync'
import { useStudio } from '@/composables/useStudio'

const studio = useStudio()
const controls = useRouteSync(studio)

const { job, filename, setMode, reset } = studio
const workspace = useTemplateRef<InstanceType<typeof Workspace>>('workspace')
const collapsed = useLocalStorage('gifkit-sidebar-collapsed', false)
const editingFrames = ref(false)
const settingsOpen = ref(false)

function closeSettings() {
  settingsOpen.value = false
  document.getElementById('settings-toggle')?.focus()
}

function handleEscape(event: KeyboardEvent) {
  if (
    settingsOpen.value &&
    !event.defaultPrevented &&
    !document.fullscreenElement
  ) {
    closeSettings()
  }
}

watch(
  () => job.mode,
  () => {
    editingFrames.value = false
  },
)
</script>
<template>
  <TooltipProvider :delay-duration="250">
    <div
      class="flex h-dvh overflow-hidden flex-col"
      :class="collapsed ? '[--sidebar-width:4rem]' : '[--sidebar-width:15rem]'"
      @keydown.esc="handleEscape"
      @dragover.prevent
      @drop.prevent="workspace?.importFiles($event.dataTransfer?.files)"
    >
      <FrameToolsDialog v-model:open="editingFrames">
        <Header
          v-model:settings-open="settingsOpen"
          v-model:collapsed="collapsed"
          :studio="studio"
          :controls="controls"
          @import="workspace?.chooseFiles()"
        />
        <div class="flex min-h-0 flex-1 flex-col desktop:flex-row">
          <Sidebar
            :collapsed="collapsed"
            :mode="job.mode"
            :active-scene="filename ? undefined : job.scene"
            @mode="setMode"
            @scene="reset(job.mode, $event)"
          />

          <div class="flex min-h-0 min-w-0 flex-1 flex-col tablet:flex-row">
            <Workspace
              ref="workspace"
              :studio="studio"
              :controls="controls"
            />
            <Transition
              enter-active-class="motion-safe:transition-[width,height] duration-200 ease-out"
              leave-active-class="motion-safe:transition-[width,height] duration-200 ease-in"
              enter-from-class="max-tablet:h-0! tablet:w-0!"
              leave-to-class="max-tablet:h-0! tablet:w-0!"
            >
              <Settings
                v-if="settingsOpen"
                :studio="studio"
                :controls="controls"
                @close="closeSettings"
              />
            </Transition>
          </div>
        </div>
      </FrameToolsDialog>
    </div>
  </TooltipProvider>
</template>
