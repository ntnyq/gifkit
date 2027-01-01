import { Palette } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Palette Studio example configuration.
 */
export default defineExample({
  group: 'color',
  order: 420,
  name: 'Palette Studio',
  label: 'mode.palette',
  icon: Palette,
  capabilities: { image: 'palette' },
  defaults: { colors: 16 },
  query: { palette: QUERY.palette },
  loadSettings() {
    return import('./Palette.vue')
  },
})
