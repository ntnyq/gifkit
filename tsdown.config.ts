import { defineConfig } from 'tsdown'

export default defineConfig({
  clean: true,
  deps: {
    neverBundle: ['node:worker_threads'],
  },
  dts: true,
  entry: {
    browser: 'src/browser.ts',
    decode: 'src/decode.ts',
    index: 'src/index.ts',
    palette: 'src/palette.ts',
    'worker/entry': 'src/worker/entry.ts',
    'worker/index': 'src/worker/index.ts',
    'worker/node': 'src/worker/node.ts',
  },
  platform: 'neutral',
})
