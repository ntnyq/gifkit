import { Film } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Video to GIF example configuration.
 */
export default defineExample({
  group: 'create',
  order: 130,
  name: 'Video to GIF',
  label: 'mode.video',
  icon: Film,
  capabilities: { isVideo: true, canOptimize: true },
  query: QUERY.video,
  loadSettings() {
    return import('./VideoToGif.vue')
  },
})
