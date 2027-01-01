<script setup lang="ts">
import { BookOpen, Languages, Moon, Sun } from '@lucide/vue'
import { useDark, usePreferredReducedMotion } from '@vueuse/core'
import { siGithub } from 'simple-icons'
import { computed, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import Hint from '@/components/common/Hint.vue'
import IconButton from '@/components/common/IconButton.vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { localePref } from '@/i18n'
import { LOCALES } from '@/i18n/labels'

const toolClass =
  'size-9 rounded-lg max-xs:h-8.5 max-xs:w-8 icon:size-4.75 max-xs:icon:size-4.25 motion-safe:icon:transition-transform motion-safe:icon:duration-250 motion-safe:hover:icon:scale-108'
const { t } = useI18n()
const isDark = useDark({ storageKey: 'gifkit-theme', disableTransition: false })
const motion = usePreferredReducedMotion()
const themeLabel = computed(() =>
  t(isDark.value ? 'header.light' : 'header.dark'),
)

async function toggleTheme(event: MouseEvent) {
  if (motion.value === 'reduce' || !document.startViewTransition) {
    isDark.value = !isDark.value

    return
  }

  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const radius = Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y),
  )
  const transition = document.startViewTransition(async () => {
    isDark.value = !isDark.value
    await nextTick()
  })

  try {
    await transition.ready
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${radius}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: 420,
        easing: 'ease-out',
        pseudoElement: '::view-transition-new(root)',
      },
    )
  } catch {
    // A subsequent navigation or theme change can skip the transition.
  }
}
</script>
<template>
  <div class="flex items-center gap-1.25 max-xs:gap-px">
    <DropdownMenu>
      <Hint :text="t('header.language')">
        <DropdownMenuTrigger as-child>
          <Button
            variant="ghost"
            size="icon"
            :class="toolClass"
            :aria-label="t('header.language')"
          >
            <Languages />
          </Button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent
        align="end"
        :side-offset="8"
        :collision-padding="8"
        class="min-w-44.5 rounded-xl"
      >
        <DropdownMenuRadioGroup v-model="localePref">
          <DropdownMenuRadioItem
            v-for="(label, id) in { auto: t('header.auto'), ...LOCALES }"
            :key="id"
            :value="id"
            :lang="id === 'auto' ? undefined : id"
          >
            {{ label }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    <IconButton
      :class="toolClass"
      :label="themeLabel"
      @click="toggleTheme"
    >
      <Sun v-if="isDark" /><Moon v-else />
    </IconButton>
    <Separator
      orientation="vertical"
      class="mx-0.5 vertical:h-5.5 max-xs:hidden tablet:mx-2.25"
    />
    <IconButton
      v-for="docs in [true, false]"
      :key="String(docs)"
      as="a"
      :class="toolClass"
      :label="docs ? t('header.docs') : 'GitHub'"
      :href="
        'https://github.com/ntnyq/gifkit' + (docs ? '/tree/main/docs' : '')
      "
      target="_blank"
      rel="noreferrer"
    >
      <BookOpen v-if="docs" />
      <svg
        v-else
        viewBox="0 0 24 24"
        class="fill-current"
        aria-hidden="true"
      >
        <path :d="siGithub.path" />
      </svg>
    </IconButton>
  </div>
</template>
