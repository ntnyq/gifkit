<script setup lang="ts">
import { shallowRef, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import FrameCanvas from '@/components/common/FrameCanvas.vue'
import Hint from '@/components/common/Hint.vue'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { SCENES } from '@/config/studio'
import { EXAMPLES, EXAMPLE_LIST } from '@/examples'
import { renderScene } from '@/gif/scenes'
import { SCENE_KEYS } from '@/i18n/labels'
import { getExample } from '@/router/url'
import type { Mode, Scene } from '@/types/studio'

const props = defineProps<{
  mode: Mode
  collapsed: boolean
  activeScene?: Scene
}>()
const emit = defineEmits<{
  mode: [mode: Mode]
  scene: [scene: Scene]
}>()
const entryClass =
  'h-auto justify-start gap-2 text-left tracking-tight whitespace-normal aria-pressed:bg-indigo-50 dark:aria-pressed:bg-indigo-500/20 aria-pressed:font-semibold aria-pressed:text-indigo-600 dark:aria-pressed:text-indigo-300'
const { t } = useI18n()
const thumbs = SCENES.map(scene => renderScene(scene, 0, 160))
const expanded = shallowRef(Object.keys(EXAMPLES))

const navigation = useTemplateRef('navigation')

watch(
  [navigation, () => props.mode, () => props.collapsed],
  () => {
    navigation.value
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)

watch(
  () => props.mode,
  mode => {
    const { group } = getExample(mode)

    if (!expanded.value.includes(group)) {
      expanded.value = [...expanded.value, group]
    }
  },
)
</script>
<template>
  <aside
    id="sidebar"
    :class="collapsed && 'desktop:px-2'"
    class="flex shrink-0 items-center gap-1 overflow-auto border-r bg-white dark:bg-gray-800 px-2.5 py-1.5 font-medium max-desktop:border-b min-h-0 tablet:gap-2.5 tablet:px-4 tablet:py-2 desktop:flex-col desktop:items-stretch desktop:w-(--sidebar-width) desktop:py-3"
  >
    <div
      class="min-w-0 flex-1 font-semibold tablet:flex-none tablet:w-50 tablet:font-medium desktop:hidden"
    >
      <NativeSelect
        :aria-label="t('nav.examples')"
        class="bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border-transparent font-semibold text-sm"
        :model-value="mode"
        @update:model-value="emit('mode', $event as Mode)"
      >
        <NativeSelectOptGroup
          v-for="(modes, group) in EXAMPLES"
          :key="group"
          :label="t('group.' + group)"
        >
          <NativeSelectOption
            v-for="{ name, label } in modes"
            :key="name"
            :value="name"
          >
            {{ t(label) }}
          </NativeSelectOption>
        </NativeSelectOptGroup>
      </NativeSelect>
    </div>
    <nav
      ref="navigation"
      class="hidden desktop:block min-h-0 flex-1 overflow-auto scrollbar-thin"
      :aria-label="t('nav.examples')"
    >
      <div
        v-if="collapsed"
        class="flex flex-col items-center gap-1 py-1"
      >
        <Hint
          v-for="{ name, label, icon } in EXAMPLE_LIST"
          :key="name"
          :text="t(label)"
          side="right"
        >
          <Button
            variant="ghost"
            size="icon"
            :class="[entryClass, 'size-9 justify-center']"
            :aria-label="t(label)"
            :aria-pressed="name === mode"
            @click="emit('mode', name)"
          >
            <component :is="icon" />
          </Button>
        </Hint>
      </div>
      <Accordion
        v-else
        v-model="expanded"
        type="multiple"
      >
        <AccordionItem
          v-for="(modes, group) in EXAMPLES"
          :key="group"
          :value="group"
        >
          <AccordionTrigger>{{ t('group.' + group) }}</AccordionTrigger>
          <AccordionContent>
            <Button
              v-for="{ name, label, icon } in modes"
              :key="name"
              variant="ghost"
              :class="[entryClass, 'group mb-px w-full p-2']"
              :aria-pressed="name === mode"
              @click="emit('mode', name)"
            >
              <component
                :is="icon"
                class="text-gray-500 dark:text-gray-400 group-aria-pressed:text-inherit"
              />{{ t(label) }}
            </Button>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </nav>
    <div
      :class="
        collapsed && 'desktop:flex-col desktop:items-center desktop:gap-1'
      "
      class="flex flex-none desktop:justify-between desktop:flex-wrap desktop:border-t desktop:pt-3"
    >
      <h2
        v-if="!collapsed"
        class="w-full px-2 mb-2 hidden text-sm/tight font-semibold text-gray-500 dark:text-gray-400 desktop:block"
      >
        {{ t('nav.scenes') }}
      </h2>
      <Hint
        v-for="(scene, i) in SCENES"
        :key="scene"
        :text="t(SCENE_KEYS[scene])"
        :side="collapsed ? 'right' : 'top'"
      >
        <Button
          variant="ghost"
          :class="[
            entryClass,
            'gap-0 p-1.75 desktop:p-1 desktop:aria-pressed:ring-2 desktop:aria-pressed:ring-inset desktop:aria-pressed:ring-indigo-500',
          ]"
          :aria-label="t(SCENE_KEYS[scene])"
          :aria-pressed="scene === activeScene"
          @click="emit('scene', scene)"
        >
          <FrameCanvas
            :image="thumbs[i]"
            class="aspect-3/2 w-8.75 rounded-sm object-cover"
            :class="!collapsed && 'desktop:w-14'"
          />
        </Button>
      </Hint>
    </div>
    <small
      v-if="!collapsed"
      class="hidden text-center font-normal text-gray-500 dark:text-gray-400 desktop:block"
      >{{ t('nav.drop') }}</small
    >
  </aside>
</template>
