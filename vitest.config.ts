import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    alias: {
      '@': fileURLToPath(new URL('./playground/src', import.meta.url)),
      '@ntnyq/gifkit': fileURLToPath(new URL('./src', import.meta.url)),
    },
    watch: false,
  },
})
