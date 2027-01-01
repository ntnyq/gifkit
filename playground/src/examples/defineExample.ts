import type { LucideIcon } from '@lucide/vue'
import { defineAsyncComponent, type AsyncComponentLoader } from 'vue'
import {
  QUERY,
  LIMITS,
  choice,
  numeric,
  getSlug,
  type QueryRule,
} from '@/config/query'
import { SELECT_OPTIONS, STRATEGIES, DISPOSALS } from '@/config/studio'
import type en from '@/i18n/en.json'
import type { VIEW_KEYS } from '@/i18n/labels'
import type { Dither } from '@/types/studio'
import { defineCapabilities } from './capabilities'

/**
 * Shared encoder settings. Jobs copy these values before editing.
 */
const DEFAULT_SETTINGS = {
  width: 320,
  fps: 15,
  colors: 64,
  dither: 'none' as Dither,
  loop: true,
  optimize: false,
  threshold: 128,
  alphaDither: 'none' as Dither,
  matte: '#ffffff',
  raw: false,
}

/**
 * The first tab is the initial view and the fallback for invalid URLs.
 */
const DEFAULT_VIEWS = ['GIF', 'Original', 'Split'] as const

/**
 * Preview tab names with a label in the playground.
 */
type Preview = 'GIF' | keyof typeof VIEW_KEYS

/**
 * Apply shared defaults and derive URL rules from each example's capabilities.
 *
 * @param example - Example-specific options and settings component loader
 * @returns Complete configuration used by the studio and router
 */
export function defineExample<
  const Name extends string,
  const Views extends readonly [Preview, ...Preview[]] = typeof DEFAULT_VIEWS,
>(example: {
  group: keyof typeof en.group
  order: number
  isDefault?: boolean
  name: Name
  label: `mode.${keyof typeof en.mode}`
  icon: LucideIcon
  capabilities: Parameters<typeof defineCapabilities>[0]
  defaults?: Partial<typeof DEFAULT_SETTINGS>
  views?: Views
  query?: Record<string, QueryRule>
  loadSettings: AsyncComponentLoader
}) {
  const capabilities = defineCapabilities(example.capabilities)
  const views = example.views ?? DEFAULT_VIEWS
  const { isComparison, comparison, maxColors } = capabilities
  const query = {
    scene: QUERY.scene,
    width: choice(
      isComparison ? SELECT_OPTIONS.comparisonWidth : SELECT_OPTIONS.width,
    ),
    fps: numeric(isComparison ? LIMITS.comparisonFps : LIMITS.fps),
    colors: numeric({ min: 2, max: maxColors }),
    dither: QUERY.dither,
    ...(!capabilities.isStill && { loop: QUERY.loop }),
    ...(capabilities.canOptimize && { optimize: QUERY.optimize }),
    ...example.query,
    ...(comparison && {
      variant: numeric({
        min: 0,
        max: (comparison === 'palette' ? STRATEGIES : DISPOSALS).length - 1,
      }),
    }),
    view: choice(views, value => getSlug(String(value))),
    ...(views.includes('Split') && { split: QUERY.split }),
  }

  return {
    group: example.group,
    order: example.order,
    isDefault: example.isDefault ?? false,
    name: example.name,
    label: example.label,
    icon: example.icon,
    capabilities,
    defaults: { ...DEFAULT_SETTINGS, ...example.defaults },
    views,
    settings: defineAsyncComponent(example.loadSettings),
    query,
  }
}
