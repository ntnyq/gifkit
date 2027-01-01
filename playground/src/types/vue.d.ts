/// <reference types="vite/client" />

/**
 * Vue single-file component imports for TypeScript tooling.
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent

  export default component
}
