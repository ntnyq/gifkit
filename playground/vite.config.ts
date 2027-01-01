import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { typeDeclarations } from './plugins/typeDeclarations.ts'
import { declarations } from './typeDeclarations.config.ts'

export default defineConfig({
  base: '/',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'reka-ui', test: /[\\/]node_modules[\\/]reka-ui[\\/]/ },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      '@shikijs/core',
      '@shikijs/engine-javascript',
      '@shikijs/langs/typescript',
      '@shikijs/themes/github-dark',
      '@shikijs/themes/github-light',
    ],
  },
  plugins: [typeDeclarations(declarations), vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@ntnyq/gifkit': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
})
