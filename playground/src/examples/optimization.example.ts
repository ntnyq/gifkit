import { ChartNoAxesCombined } from '@lucide/vue'
import { defineExample } from './defineExample'

/**
 * Optimization Lab example configuration.
 */
export default defineExample({
  group: 'encoding',
  order: 510,
  name: 'Optimization Lab',
  label: 'mode.optimization',
  icon: ChartNoAxesCombined,
  capabilities: {
    isOptimizer: true,
    canOptimize: true,
  },
  defaults: { optimize: true },
  loadSettings() {
    return import('./Optimization.vue')
  },
})
