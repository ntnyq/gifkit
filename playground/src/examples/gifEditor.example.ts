import { Scissors } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * GIF Editor example configuration.
 */
export default defineExample({
  group: 'edit',
  order: 210,
  name: 'GIF Editor',
  label: 'mode.editor',
  icon: Scissors,
  capabilities: { editor: 'gif' },
  query: {
    ...QUERY.playback,
    scale: QUERY.scale,
    ...QUERY.trim,
    order: QUERY.order,
  },
  loadSettings() {
    return import('./GifEditor.vue')
  },
})
