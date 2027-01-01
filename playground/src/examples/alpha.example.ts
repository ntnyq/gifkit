import { Blend } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Transparency Lab example configuration.
 */
export default defineExample({
  group: 'color',
  order: 430,
  name: 'Transparency Lab',
  label: 'mode.transparency',
  icon: Blend,
  capabilities: { image: 'alpha' },
  query: QUERY.alpha,
  loadSettings() {
    return import('./Alpha.vue')
  },
})
