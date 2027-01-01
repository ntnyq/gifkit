import { dirname } from 'node:path'
import { generateTypeDeclarations } from '../plugins/typeDeclarations.ts'
import { declarations } from '../typeDeclarations.config.ts'

generateTypeDeclarations(declarations, dirname(import.meta.dirname))
