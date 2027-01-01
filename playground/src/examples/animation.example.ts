import { Clapperboard } from '@lucide/vue'
import { defineExample } from './defineExample'

/**
 * Animation Studio example configuration.
 */
export default defineExample({
  group: 'create',
  order: 110,
  isDefault: true,
  name: 'Animation Studio',
  label: 'mode.animation',
  icon: Clapperboard,
  capabilities: { canOptimize: true },
  loadSettings() {
    return import('./Animation.vue')
  },
})
