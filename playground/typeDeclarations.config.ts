import type { TypeDeclarationsConfig } from './plugins/typeDeclarations.ts'

export const declarations = {
  alias: '@',
  groups: {
    Controls: 'config/query.ts#DEFAULT_CONTROLS',
    Example: 'examples/*.example.ts',
  },
  outFile: 'src/types/playground.generated.d.ts',
  scanDir: 'src',
} satisfies TypeDeclarationsConfig
