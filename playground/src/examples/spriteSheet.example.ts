import { Grid3x3 } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Sprite Sheet example configuration.
 */
export default defineExample({
  group: 'edit',
  order: 220,
  name: 'Sprite Sheet',
  label: 'mode.sprite',
  icon: Grid3x3,
  capabilities: { editor: 'sheet' },
  query: { ...QUERY.playback, scale: QUERY.scale, ...QUERY.sheet },
  loadSettings() {
    return import('./SpriteSheet.vue')
  },
})
