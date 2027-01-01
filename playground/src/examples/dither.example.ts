import { Grid2x2 } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Dithering Lab example configuration.
 */
export default defineExample({
  group: 'color',
  order: 410,
  name: 'Dithering Lab',
  label: 'mode.dithering',
  icon: Grid2x2,
  capabilities: { image: 'dither' },
  defaults: { colors: 8 },
  views: ['Compare', 'GIF'],
  query: { zoom: QUERY.zoom },
  loadSettings() {
    return import('./Dither.vue')
  },
})
