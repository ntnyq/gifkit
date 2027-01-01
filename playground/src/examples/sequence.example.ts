import { Images } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Image Sequence example configuration.
 */
export default defineExample({
  group: 'create',
  order: 120,
  name: 'Image Sequence',
  label: 'mode.sequence',
  icon: Images,
  capabilities: { editor: 'sequence' },
  query: { ...QUERY.playback, fit: QUERY.fit, order: QUERY.order },
  loadSettings() {
    return import('./Sequence.vue')
  },
})
