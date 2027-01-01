import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import {
  dirname,
  isAbsolute,
  matchesGlob,
  normalize,
  relative,
  resolve,
  sep,
} from 'node:path'
import type { Plugin } from 'vite'
import { createExportCache, type ExportAnalysis } from './collectExports.ts'
import {
  createDeclarationCache,
  type DeclarationCache,
  type DeclarationCacheOptions,
} from './declarationCache.ts'

/** Paths resolve from the Vite root. Glob patterns resolve from scanDir. */
export interface TypeDeclarationsOptions {
  scanDir: string
  /** Import alias for scanDir. Set false to override an inherited alias with relative imports. */
  alias?: string | false
  include: string | readonly string[]
  exclude?: readonly string[]
  /** Defaults to "default". A list combines the specified exports into a union. */
  exportName?: string | readonly string[]
  /** Use "type" for interfaces and type aliases instead of runtime values. */
  exportKind?: 'value' | 'type'
  typeName: string
  /** Entries resolving to the same file are emitted in configuration order. */
  outFile: string
}

type SharedOptions = Partial<Omit<TypeDeclarationsOptions, 'typeName'>>
type GroupOptions = SharedOptions & { typeName: string }
type NamedGroup = SharedOptions | TypeDeclarationsOptions['include']

interface CacheConfig {
  /** Dev-server persistence only. Set false to keep incremental analysis in memory only. */
  cache?: boolean | DeclarationCacheOptions
}

/** Group fields replace top-level defaults, including array-valued options. */
export interface TypeDeclarationsGroups extends SharedOptions, CacheConfig {
  /**
   * Object keys supply type names. A pattern or list of patterns sets include.
   * Each shorthand pattern can select comma-separated exports after #,
   * e.g. "config/query.ts#DEFAULT_CONTROLS,VIDEO_CONTROLS".
   * Mix values and types with "config/query.ts#DEFAULT_CONTROLS,type:QueryOptions".
   * A leading #type: defaults the list to types. Use value: to select a value in that list.
   * #* selects all values and #type:* selects all types, including default exports.
   * Required type parameters use any. Optional parameters keep their defaults.
   * Use an explicit include for paths containing a literal #.
   */
  groups: readonly GroupOptions[] | Record<string, NamedGroup>
}

export type TypeDeclarationsConfig =
  | TypeDeclarationsGroups
  | (TypeDeclarationsOptions & CacheConfig)
  | readonly TypeDeclarationsOptions[]

interface ExportMember {
  name: string
  typeOnly: boolean
}

interface ExportPattern {
  pattern: string
  members: ExportMember[]
}

interface ResolvedType {
  options: TypeDeclarationsOptions
  directory: string
  patterns: ExportPattern[]
}

const identifier = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u

// Vite resolves symlinks in its root, but absolute options may still use the
// original path. Resolve existing parents even before the output directory exists.
function resolvePath(root: string, path: string) {
  const absolute = resolve(root, path)
  let parent = absolute

  while (!existsSync(parent) && dirname(parent) !== parent) {
    parent = dirname(parent)
  }

  return resolve(realpathSync(parent), relative(parent, absolute))
}

function resolvePatterns(options: TypeDeclarationsOptions, shorthand = false) {
  const { include, typeName, exportName = 'default' } = options
  const defaults = typeof exportName === 'string' ? [exportName] : exportName
  const includes = typeof include === 'string' ? [include] : include

  return includes.map((entry): ExportPattern => {
    const separator = shorthand ? entry.indexOf('#') : -1
    const pattern = separator === -1 ? entry : entry.slice(0, separator)
    const suffix =
      separator === -1 ? undefined : entry.slice(separator + 1).trim()
    const defaultTypeOnly =
      options.exportKind === 'type' || !!suffix?.startsWith('type:')
    const members = (suffix?.split(',') ?? defaults).map(
      (item): ExportMember => {
        const token = suffix === undefined ? item : item.trim()
        const prefix =
          suffix === undefined ? undefined : /^(type|value):/.exec(token)

        return {
          name: prefix ? token.slice(prefix[0].length).trim() : token,
          typeOnly: prefix ? prefix[1] === 'type' : defaultTypeOnly,
        }
      },
    )

    if (!pattern) {
      throw new TypeError(`Missing include for ${typeName}`)
    }

    if (
      !members.length ||
      members.some(({ name }) => name !== '*' && !identifier.test(name))
    ) {
      throw new TypeError(`Invalid export name for ${typeName}`)
    }

    return {
      pattern,
      members,
    }
  })
}

function normalizeOptions(
  config: TypeDeclarationsConfig,
): readonly (GroupOptions & { shorthand?: boolean })[] {
  if (!('groups' in config)) {
    return 'typeName' in config ? [config] : config
  }

  const { groups, cache: _cache, ...defaults } = config

  if (Array.isArray(groups)) {
    return groups.map(group => Object.assign({}, defaults, group))
  }

  return Object.entries(groups).map(([typeName, group]) => {
    const shorthand = typeof group === 'string' || Array.isArray(group)
    const options = shorthand ? { include: group } : group

    return Object.assign({}, defaults, options, { typeName, shorthand })
  })
}

function assertRequiredOptions(
  options: GroupOptions,
): asserts options is TypeDeclarationsOptions {
  for (const key of ['scanDir', 'include', 'outFile'] as const) {
    if (!options[key]?.length) {
      throw new TypeError(`Missing ${key} for ${options.typeName}`)
    }
  }
}

function resolveGroups(config: TypeDeclarationsConfig, root: string) {
  const outputs = new Map<string, ResolvedType[]>()

  for (const { shorthand, ...options } of normalizeOptions(config)) {
    assertRequiredOptions(options)

    const { typeName } = options
    const patterns = resolvePatterns(options, shorthand)
    const directory = resolvePath(root, options.scanDir)
    const output = resolvePath(root, options.outFile)

    if (!identifier.test(typeName)) {
      throw new TypeError(`Invalid type name: ${typeName}`)
    }

    if (!output.endsWith('.d.ts')) {
      throw new TypeError('outFile must end in .d.ts')
    }

    const types = outputs.get(output) ?? []

    if (types.some(type => type.options.typeName === typeName)) {
      throw new TypeError(`Duplicate type name "${typeName}" in ${output}`)
    }

    types.push({ options, directory, patterns })
    outputs.set(output, types)
  }

  return outputs
}

function matchingPatterns(
  { directory, options, patterns }: ResolvedType,
  path: string,
) {
  const file = relative(directory, path).split(sep).join('/')

  if (
    isAbsolute(file) ||
    file.startsWith('../') ||
    /\.d\.[cm]?ts$/.test(file) ||
    options.exclude?.some(pattern => matchesGlob(file, pattern))
  ) {
    return []
  }

  return patterns.filter(({ pattern }) => matchesGlob(file, pattern))
}

function moduleReference(base: string, path: string, prefix = '.') {
  const file = relative(base, path)
    .split(sep)
    .join('/')
    .replace(/\.tsx?$/, '')
  const specifier = file.startsWith('../') ? file : prefix + '/' + file
  const escaped = JSON.stringify(specifier).slice(1, -1).replaceAll("'", "\\'")

  return `import('${escaped}')`
}

function matchFiles(
  type: ResolvedType,
  cache?: DeclarationCache,
  refresh = false,
) {
  const { directory, patterns } = type
  const globs = patterns.map(item => item.pattern)

  function scan() {
    const files = globSync(globs, { cwd: directory, withFileTypes: true })
      .filter(file => file.isFile())
      .map(file => resolve(file.parentPath, file.name))

    return [...new Set(files)].toSorted()
  }

  const paths = cache?.match(directory, globs, scan, refresh) ?? scan()

  return paths.map(path => ({
    path,
    selectors: matchingPatterns(type, path).flatMap(match => match.members),
  }))
}

function renderType(
  output: string,
  type: ResolvedType,
  files: ReturnType<typeof matchFiles>,
  modules: ExportAnalysis['modules'],
) {
  const { directory, patterns, options } = type
  const { typeName } = options
  const base = options.alias ? directory : dirname(output)
  const members = new Set<string>()

  for (const { path, selectors } of files) {
    const reference = moduleReference(base, path, options.alias || undefined)

    for (const { name, typeOnly } of selectors) {
      const prefix = typeOnly ? '' : 'typeof '
      const selected =
        name === '*'
          ? (modules.get(path)?.[typeOnly ? 'types' : 'values'] ?? [])
          : [name]

      for (const key of selected) {
        members.add(`${prefix}${reference}.${key}`)
      }
    }
  }

  const imports = [...members]
  const names = [
    ...new Set(
      patterns.flatMap(item => item.members.map(member => member.name)),
    ),
  ]
  const exports = names.map(name => '`' + name + '`').join(', ')
  const alias = `/**\n * Derived from ${exports} in the matched modules.\n */\nexport type ${typeName} =`

  return imports.length > 1
    ? [alias, ...imports.map(item => '  | ' + item)].join('\n')
    : `${alias} ${imports[0] ?? 'never'}`
}

function createGenerator(
  config: TypeDeclarationsConfig,
  root: string,
  cache?: DeclarationCache,
) {
  const outputs = resolveGroups(config, root)
  const collectExports = createExportCache(cache)
  const matches = new Map<ResolvedType, ReturnType<typeof matchFiles>>()
  let previous: ExportAnalysis | undefined

  function generate(path?: string, changed = false) {
    if (
      path &&
      (outputs.has(path) || (changed && !previous?.dependencies.has(path)))
    ) {
      return []
    }

    const dirty = new Set<string>()
    const roots = new Set<string>()

    for (const [output, types] of outputs) {
      for (const type of types) {
        let files = matches.get(type)

        if (
          !files ||
          (path && !changed && matchingPatterns(type, path).length)
        ) {
          files = matchFiles(type, cache, !!path)
          matches.set(type, files)
          dirty.add(output)
        }

        for (const file of files) {
          if (file.selectors.some(member => member.name === '*')) {
            roots.add(file.path)
          }
        }
      }
    }

    if (!dirty.size && path && !previous?.dependencies.has(path)) {
      return []
    }

    const analysis = collectExports(roots, path)
    const { modules, dependencies } = analysis

    for (const [output, types] of outputs) {
      if (
        !dirty.has(output) &&
        !types.some(type =>
          matches
            .get(type)!
            .some(
              file =>
                modules.get(file.path) !== previous?.modules.get(file.path),
            ),
        )
      ) {
        continue
      }

      const declaration = [
        '// Generated by plugins/typeDeclarations.ts. Do not edit.',
        '',
        types
          .map(type => renderType(output, type, matches.get(type)!, modules))
          .join('\n\n'),
        '',
      ].join('\n')

      if (!existsSync(output) || readFileSync(output, 'utf8') !== declaration) {
        mkdirSync(dirname(output), { recursive: true })
        writeFileSync(output, declaration)
      }
    }

    const added = [...dependencies].filter(
      file => !previous?.dependencies.has(file),
    )

    cache?.flush(roots)
    previous = analysis

    return added
  }

  const directories = [...outputs.values()].flatMap(types =>
    types.map(type => type.directory),
  )

  return {
    generate,
    watch: [...new Set([...directories, ...generate()])],
  }
}

/** One-shot generation has no shared state across calls. */
export function generateTypeDeclarations(
  config: TypeDeclarationsConfig,
  root = process.cwd(),
) {
  createGenerator(config, root)
}

function createDevCache(
  config: TypeDeclarationsConfig,
  cacheDir: string,
  root: string,
) {
  if (!('cache' in config)) {
    return createDeclarationCache(cacheDir, root, config)
  }

  const { cache, ...declarations } = config

  if (cache === false) {
    return undefined
  }

  return createDeclarationCache(
    cacheDir,
    root,
    declarations,
    cache === true ? undefined : cache,
  )
}

export function typeDeclarations(config: TypeDeclarationsConfig): Plugin {
  let generator: ReturnType<typeof createGenerator>

  return {
    name: 'gifkit:type-declarations',
    configResolved({ root, cacheDir, command }) {
      const cache =
        command === 'serve' && cacheDir
          ? createDevCache(config, cacheDir, root)
          : undefined

      generator = createGenerator(config, root, cache)
    },
    configureServer({ watcher }) {
      function sync(path: string, changed = false) {
        const added = generator.generate(normalize(path), changed)

        if (added.length) {
          watcher.add(added)
        }
      }

      watcher.add(generator.watch)
      watcher
        .on('add', path => sync(path))
        .on('unlink', path => sync(path))
        .on('change', path => sync(path, true))
    },
  }
}
