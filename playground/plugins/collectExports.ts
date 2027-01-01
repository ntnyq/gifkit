import { createRequire } from 'node:module'
import { basename, dirname, join, normalize, sep } from 'node:path'
import type ts from 'typescript'
import type { CachedModule, DeclarationCache } from './declarationCache.ts'

export interface ModuleExports {
  values: string[]
  types: string[]
}

export interface ExportAnalysis {
  modules: Map<string, ModuleExports>
  dependencies: Set<string>
}

const load = createRequire(import.meta.url)

/** Supply only required arguments so optional parameters keep their defaults. */
function typeReference(compiler: typeof ts, target: ts.Symbol, name: string) {
  const declaration = target.declarations?.find(
    node =>
      compiler.isInterfaceDeclaration(node) ||
      compiler.isTypeAliasDeclaration(node) ||
      compiler.isClassDeclaration(node),
  )
  const required = declaration?.typeParameters?.filter(param => !param.default)

  return required?.length
    ? name + '<' + required.map(() => 'any').join(', ') + '>'
    : name
}

function inspectModules(
  compiler: typeof ts,
  program: ts.Program,
  paths: Set<string>,
) {
  const modules = new Map<string, ModuleExports>()
  const checker = program.getTypeChecker()

  // TypeScript flattens star re-exports, including "export type *".
  // Follow only runtime star edges when deciding if a value is accessible.
  function exportsValue(
    module: ts.Symbol,
    symbol: ts.Symbol,
    seen = new Set<ts.Symbol>(),
  ): boolean {
    if (seen.has(module)) {
      return false
    }

    seen.add(module)

    if (module.exports?.has(symbol.escapedName)) {
      return true
    }

    for (const source of module.declarations ?? []) {
      if (!compiler.isSourceFile(source)) {
        continue
      }

      for (const node of source.statements) {
        if (
          !compiler.isExportDeclaration(node) ||
          node.exportClause ||
          node.isTypeOnly ||
          !node.moduleSpecifier
        ) {
          continue
        }

        const target = checker.getSymbolAtLocation(node.moduleSpecifier)

        if (target && exportsValue(target, symbol, seen)) {
          return true
        }
      }
    }

    return false
  }

  for (const path of paths) {
    const source = program.getSourceFile(path)
    const module = source && checker.getSymbolAtLocation(source)
    const values: string[] = []
    const types: string[] = []

    modules.set(path, { values, types })

    if (!module) {
      continue
    }

    for (const symbol of checker.getExportsOfModule(module)) {
      const name = symbol.getName()

      if (!/^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(name)) {
        throw new TypeError(`Unsupported export name "${name}" in ${path}`)
      }

      let target = symbol
      let typeOnly = false
      const seen = new Set<ts.Symbol>()

      while (target.flags & compiler.SymbolFlags.Alias && !seen.has(target)) {
        seen.add(target)
        typeOnly ||= !!target.declarations?.some(
          compiler.isTypeOnlyImportOrExportDeclaration,
        )
        target = checker.getImmediateAliasedSymbol(target) ?? target
      }

      if (
        !typeOnly &&
        target.flags & compiler.SymbolFlags.Value &&
        exportsValue(module, symbol)
      ) {
        values.push(name)
      }

      if (target.flags & compiler.SymbolFlags.Type) {
        types.push(typeReference(compiler, target, name))
      }
    }

    values.sort()
    types.sort()
  }

  return modules
}

function createProject(compiler: typeof ts, config: string | undefined) {
  const configFiles = new Set<string>()
  const settings = config
    ? compiler.getParsedCommandLineOfConfigFile(
        config,
        {},
        {
          ...compiler.sys,
          readFile(path) {
            configFiles.add(normalize(path))

            return compiler.sys.readFile(path)
          },
          onUnRecoverableConfigFileDiagnostic: () => {},
        },
      )?.options
    : undefined
  const options: ts.CompilerOptions = {
    module: compiler.ModuleKind.ESNext,
    moduleResolution: compiler.ModuleResolutionKind.Bundler,
    ...settings,
    allowJs: true,
    noLib: true,
    types: [],
  }
  let builder: ts.SemanticDiagnosticsBuilderProgram | undefined
  const modules = new Map<string, ModuleExports>()
  const dependencies = new Map<string, Set<string>>()
  // Remember unresolved imports so adding a previously missing file refreshes its importers.
  const missing = new Map<string, Set<string>>()

  function update(roots: Set<string>, changed?: string) {
    const affected = new Set<string>()
    const invalidated = new Set<string>()

    if (changed) {
      for (const [source, candidates] of missing) {
        if (candidates.has(changed)) {
          invalidated.add(source)
        }
      }
    }

    for (const path of roots) {
      const deps = dependencies.get(path)

      if (
        !deps ||
        (changed && deps.has(changed)) ||
        [...invalidated].some(file => deps.has(file))
      ) {
        affected.add(path)
      }
    }

    const removed = [...modules.keys()].filter(path => !roots.has(path))

    if (!affected.size && !removed.length) {
      return
    }

    let previous = builder?.getProgram()
    const host = compiler.createIncrementalCompilerHost(options)
    const readSource = host.getSourceFile

    // A new host drops stale filesystem lookups. Reuse the builder's parsed trees.
    host.getSourceFile = (file, language, onError, fresh) => {
      if (
        !fresh &&
        normalize(file) !== changed &&
        !invalidated.has(normalize(file))
      ) {
        const cached = previous?.getSourceFile(file)

        if (cached) {
          return cached
        }
      }

      missing.delete(normalize(file))

      return readSource(file, language, onError, fresh)
    }
    host.hasInvalidatedResolutions = path => invalidated.has(normalize(path))
    host.resolveModuleNameLiterals = (imports, file) => {
      const candidates = new Set<string>()

      missing.set(normalize(file), candidates)
      const resolver = {
        ...host,
        fileExists(path: string) {
          const exists = host.fileExists(path)

          if (!exists && !path.includes('/node_modules/')) {
            candidates.add(normalize(path))
          }

          return exists
        },
      }

      return imports.map(item =>
        compiler.resolveModuleName(item.text, file, options, resolver),
      )
    }

    const next = compiler.createSemanticDiagnosticsBuilderProgram(
      [...roots],
      options,
      host,
      builder,
    )

    // The new program retains its host. Release the reference to the old graph.
    previous = undefined
    const program = next.getProgram()
    const updates = inspectModules(compiler, program, affected)

    for (const path of removed) {
      modules.delete(path)
      dependencies.delete(path)
    }

    for (const [path, exports] of updates) {
      const source = program.getSourceFile(path)
      const deps = source
        ? next.getAllDependencies(source).map(file => normalize(file))
        : [path]

      dependencies.set(path, new Set(deps))
      modules.set(path, exports)
    }

    for (const path of missing.keys()) {
      if (!program.getSourceFile(path)) {
        missing.delete(path)
      }
    }

    builder = next
  }

  return {
    modules,
    configFiles,
    dependencies,
    missing,
    update,
  }
}

/** One incremental builder per tsconfig, scoped to a single generator. */
export function createExportCache(cache?: DeclarationCache) {
  const restored = new Map<string, CachedModule>()
  let initial = true
  const projects = new Map<
    string | undefined,
    ReturnType<typeof createProject>
  >()
  const configs = new Map<string, string | undefined>()

  return function collectExports(
    paths: Set<string>,
    changed?: string,
  ): ExportAnalysis {
    if (changed) {
      if (basename(changed) === 'tsconfig.json') {
        configs.clear()
      }

      for (const [config, project] of projects) {
        if (config === changed || project.configFiles.has(changed)) {
          projects.delete(config)
        }
      }
    }

    const groups = new Map<string | undefined, Set<string>>()
    const modules = new Map<string, ModuleExports>()
    const dependencies = new Set<string>()

    for (const [path, entry] of restored) {
      if (!paths.has(path) || entry.inputs.some(([file]) => file === changed)) {
        restored.delete(path)
      }
    }

    for (const path of paths) {
      const entry = initial ? cache?.restore(path) : restored.get(path)

      if (entry) {
        restored.set(path, entry)
        modules.set(path, entry.exports)

        for (const [file, stamp] of entry.inputs) {
          if (stamp === '-' && basename(file) === 'tsconfig.json') {
            continue
          }

          if (!file.includes(sep + 'node_modules' + sep)) {
            dependencies.add(file)
          }
        }

        continue
      }

      const directory = dirname(path)

      if (!configs.has(directory)) {
        const compiler: typeof ts = load('typescript')

        const found = compiler.findConfigFile(
          directory,
          compiler.sys.fileExists,
        )

        configs.set(directory, found && normalize(found))
      }

      const config = configs.get(directory)
      const group = groups.get(config) ?? new Set<string>()

      group.add(path)
      groups.set(config, group)
    }

    initial = false

    for (const config of projects.keys()) {
      if (!groups.has(config)) {
        projects.delete(config)
      }
    }

    for (const [config, roots] of groups) {
      const project =
        projects.get(config) ?? createProject(load('typescript'), config)

      for (const file of project.configFiles) {
        dependencies.add(file)
      }

      projects.set(config, project)
      const previous = cache && new Map(project.modules)

      project.update(roots, changed)

      for (const [path, exports] of project.modules) {
        modules.set(path, exports)

        if (cache && previous?.get(path) !== exports) {
          const inputs = new Set([path, ...project.configFiles])
          let directory = dirname(path)

          while (directory !== dirname(directory)) {
            const candidate = join(directory, 'tsconfig.json')

            inputs.add(candidate)

            if (candidate === config) {
              break
            }

            directory = dirname(directory)
          }

          for (const source of project.dependencies.get(path) ?? []) {
            inputs.add(source)

            for (const candidate of project.missing.get(source) ?? []) {
              inputs.add(candidate)
            }
          }

          cache.store(path, exports, inputs)
        }
      }

      for (const files of project.dependencies.values()) {
        for (const file of files) {
          if (!file.includes(sep + 'node_modules' + sep)) {
            dependencies.add(file)
          }
        }
      }

      for (const files of project.missing.values()) {
        for (const file of files) {
          dependencies.add(file)
        }
      }
    }

    return {
      modules,
      dependencies,
    }
  }
}
