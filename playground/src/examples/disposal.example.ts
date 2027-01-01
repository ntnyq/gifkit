import { Layers2 } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Disposal Lab example configuration.
 */
export default defineExample({
  group: 'inspect',
  order: 320,
  name: 'Disposal Lab',
  label: 'mode.disposal',
  icon: Layers2,
  capabilities: { comparison: 'disposal' },
  defaults: { fps: 6 },
  views: ['Compare', 'GIF'],
  query: { stage: QUERY.stage },
  loadSettings() {
    return import('./Disposal.vue')
  },
})
