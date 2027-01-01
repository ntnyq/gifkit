import { Cpu } from '@lucide/vue'
import { QUERY } from '@/config/query'
import { defineExample } from './defineExample'

/**
 * Worker Benchmark example configuration.
 */
export default defineExample({
  group: 'encoding',
  order: 520,
  name: 'Worker Benchmark',
  label: 'mode.benchmark',
  icon: Cpu,
  capabilities: { isBenchmark: true },
  query: { workers: QUERY.workers },
  loadSettings() {
    return import('./WorkerBench.vue')
  },
})
