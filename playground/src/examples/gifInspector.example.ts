import { ScanSearch } from '@lucide/vue'
import { defineExample } from './defineExample'

/**
 * GIF Inspector example configuration.
 */
export default defineExample({
  group: 'inspect',
  order: 310,
  name: 'GIF Inspector',
  label: 'mode.inspector',
  icon: ScanSearch,
  capabilities: {
    isInspector: true,
    canOptimize: true,
  },
  defaults: { optimize: true },
  views: ['Composite', 'Patch'],
  loadSettings() {
    return import('./GifInspector.vue')
  },
})
