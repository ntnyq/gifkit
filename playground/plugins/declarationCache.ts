import { hash, randomUUID } from 'node:crypto'
import {
  globSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import type { ModuleExports } from './collectExports.ts'

export interface DeclarationCacheOptions {
  /** Exact cache directory, relative to the Vite root or absolute. */
  dir?: string
  /** Lifetime in milliseconds since the last write. Defaults to seven days. */
  maxAge?: number
}

const DEFAULT_MAX_AGE = 7 * 24 * 60 * 60 * 1000

type Snapshot = [string, string][]
export interface CachedModule {
  exports: ModuleExports
  inputs: Snapshot
}
interface Files {
  paths: string[]
  directories: Snapshot
}
interface State {
  entries: Record<string, CachedModule>
  files: Record<string, Files>
}

function stamp(path: string) {
  const stat = statSync(path, { bigint: true, throwIfNoEntry: false })

  return stat ? `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}` : '-'
}

// Directory timestamps detect membership changes, including empty and missing directories.
function scanDirectories(directory: string, patterns: string[]) {
  const directories = new Set<string>()

  for (const pattern of patterns) {
    const segments = pattern.split('/')
    const magic = segments.findIndex(segment => /[*?[{(]/.test(segment))
    const depth = magic < 0 ? segments.length - 1 : magic
    const base = resolve(directory, ...segments.slice(0, depth))

    directories.add(base)

    if (
      depth < segments.length - 1 &&
      statSync(base, { throwIfNoEntry: false })?.isDirectory()
    ) {
      for (const child of globSync('**/', { cwd: base })) {
        directories.add(resolve(base, child))
      }
    }
  }

  return directories
}

// Sweep only this plugin's cache files. Never follow symlinks or remove directories.
function cleanExpired(directory: string, prefix: string, cutoff: number) {
  try {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        !entry.isFile() ||
        !entry.name.startsWith(prefix) ||
        !/^[a-f0-9]{64}\.cache$/.test(entry.name.slice(prefix.length))
      ) {
        continue
      }

      const path = join(directory, entry.name)

      try {
        if (statSync(path).mtimeMs <= cutoff) {
          rmSync(path, { force: true })
        }
      } catch {
        // Another process may have removed the file, or the directory is read-only.
      }
    }
  } catch {
    // The cache directory may not exist yet.
  }
}

/** Vite dev-server cache. Only metadata and export names are persisted. */
export function createDeclarationCache(
  cacheDir: string,
  root: string,
  config: unknown,
  options: DeclarationCacheOptions = {},
) {
  const { dir, maxAge = DEFAULT_MAX_AGE } = options

  if (!Number.isFinite(maxAge) || maxAge <= 0) {
    throw new TypeError(
      'cache.maxAge must be a positive number of milliseconds',
    )
  }

  if (dir !== undefined && !dir.trim()) {
    throw new TypeError('cache.dir must be a non-empty path')
  }

  const folder = dir ? resolve(root, dir) : join(cacheDir, 'type-declarations')
  // Custom directories may be shared with other tools. Keep the original default filenames.
  const prefix = dir ? 'type-declarations-' : ''
  const cutoff = Date.now() - maxAge

  cleanExpired(folder, prefix, cutoff)

  const load = createRequire(import.meta.url)
  const version = load('typescript/package.json').version
  const key = hash(
    'sha256',
    JSON.stringify([1, process.version, version, root, config]),
  )
  const file = join(folder, prefix + key + '.cache')
  let state: State = { entries: {}, files: {} }
  let dirty = false
  const stamps = new Map<string, string>()

  try {
    if (statSync(file).mtimeMs > cutoff) {
      const data = readFileSync(file, 'utf8')
      const body = data.slice(65)

      if (hash('sha256', body) === data.slice(0, 64)) {
        state = JSON.parse(body)
      }
    }
  } catch {
    // A missing or damaged cache is a cold start.
  }

  function fingerprint(path: string) {
    const value = stamps.get(path) ?? stamp(path)

    stamps.set(path, value)

    return value
  }

  function snapshot(paths: Set<string>): Snapshot {
    return [...paths].map(path => [path, fingerprint(path)])
  }

  function valid(inputs: Snapshot) {
    return inputs.every(([path, value]) => fingerprint(path) === value)
  }

  function match(
    directory: string,
    patterns: string[],
    scan: () => string[],
    refresh: boolean,
  ) {
    const id = JSON.stringify([directory, patterns])
    const cached = state.files[id]

    if (!refresh && cached && valid(cached.directories)) {
      return cached.paths
    }

    const paths = scan()

    state.files[id] = {
      paths,
      directories: snapshot(scanDirectories(directory, patterns)),
    }
    dirty = true

    return paths
  }

  function restore(path: string) {
    const entry = state.entries[path]

    return entry && valid(entry.inputs) ? entry : undefined
  }

  function store(path: string, exports: ModuleExports, inputs: Set<string>) {
    state.entries[path] = { exports, inputs: snapshot(inputs) }
    dirty = true
  }

  function flush(roots: Set<string>) {
    stamps.clear()

    for (const path of Object.keys(state.entries)) {
      if (!roots.has(path)) {
        delete state.entries[path]
        dirty = true
      }
    }

    if (!dirty) {
      return
    }

    const temp = file + '.' + randomUUID() + '.tmp'

    try {
      mkdirSync(folder, { recursive: true })
      const body = JSON.stringify(state)

      writeFileSync(temp, hash('sha256', body) + '\n' + body)
      renameSync(temp, file)
      dirty = false
    } catch {
      // A read-only cache directory must not block generation.
      try {
        rmSync(temp, { force: true })
      } catch {
        // Cleanup is best effort.
      }
    }
  }

  return {
    match,
    restore,
    store,
    flush,
  }
}

export type DeclarationCache = ReturnType<typeof createDeclarationCache>
