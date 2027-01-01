import { SwatchBook } from '@lucide/vue'
import { defineExample } from './defineExample'

/**
 * Palette Strategy example configuration.
 */
export default defineExample({
  group: 'color',
  order: 440,
  name: 'Palette Strategy',
  label: 'mode.strategy',
  icon: SwatchBook,
  capabilities: { comparison: 'palette' },
  defaults: { fps: 10 },
  views: ['Compare', 'Original', 'GIF', 'Split'],
  loadSettings() {
    return import('./PaletteStrategy.vue')
  },
})
