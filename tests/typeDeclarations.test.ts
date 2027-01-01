import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { createExportCache } from '../playground/plugins/collectExports'
import { createDeclarationCache } from '../playground/plugins/declarationCache'
import { generateTypeDeclarations } from '../playground/plugins/typeDeclarations'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'gifkit-declarations-'))

  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'src/widgets/nested'), { recursive: true })

  return root
}

it('generates a sorted union from overlapping globs relative to the output file', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    include: ['**/*.ts', '*.ts', '**/*.vue'],
    exclude: ['**/*.test.ts'],
    typeName: 'Widget',
    outFile: 'src/generated/types/widgets.d.ts',
  }

  for (const file of [
    'z.ts',
    'nested/a.vue',
    'nested/a.test.ts',
    'ignore.d.ts',
    'data.json',
  ]) {
    writeFileSync(join(root, 'src/widgets', file), '')
  }

  generateTypeDeclarations(options, root)
  const output = join(root, options.outFile)

  expect(readFileSync(output, 'utf8').split('export type ')[1]).toBe(
    "Widget =\n  | typeof import('../../widgets/nested/a.vue').default\n  | typeof import('../../widgets/z').default\n",
  )
  utimesSync(output, 1, 1)
  generateTypeDeclarations(options, root)
  expect(statSync(output).mtimeMs).toBe(1000)
})

it('uses the scan directory alias for nested imports', () => {
  const root = fixture()
  const outFile = 'src/types/widgets.d.ts'

  writeFileSync(join(root, 'src/widgets/nested/item.ts'), '')
  generateTypeDeclarations(
    {
      alias: '@/widgets',
      scanDir: 'src/widgets',
      include: '**/*.ts',
      typeName: 'Widget',
      outFile,
    },
    root,
  )
  expect(readFileSync(join(root, outFile), 'utf8')).toContain(
    "typeof import('@/widgets/nested/item').default",
  )
})

it('handles absolute paths, skips its own declaration and clears removed modules', () => {
  const scanDir = join(fixture(), 'src/widgets')
  const outFile = join(scanDir, 'items.d.ts')
  const options = { scanDir, include: '*.ts', typeName: 'Item', outFile }
  const source = join(scanDir, 'item.ts')

  writeFileSync(source, '')
  generateTypeDeclarations(options)
  expect(readFileSync(outFile, 'utf8')).toContain(
    "typeof import('./item').default",
  )
  rmSync(source)
  generateTypeDeclarations(options)
  expect(readFileSync(outFile, 'utf8')).toContain('export type Item = never')
})

it('rejects malformed type names and non-declaration output paths', () => {
  const options = {
    scanDir: fixture(),
    include: '*.ts',
    typeName: 'Bad Name',
    outFile: 'items.d.ts',
  }

  expect(() => generateTypeDeclarations(options)).toThrow(/type name/)
  expect(() =>
    generateTypeDeclarations({
      ...options,
      typeName: 'Item',
      outFile: 'items.ts',
    }),
  ).toThrow(/outFile/)
})

it('generates separate unions for default, named and type-only exports in one pass', () => {
  const root = fixture()
  const common = { scanDir: 'src/widgets', include: '*.ts' }

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    `
    export default 'item'
    export const size = 42
    export interface Options { label: string }
  `,
  )
  generateTypeDeclarations(
    [
      { ...common, typeName: 'Item', outFile: 'types/item.d.ts' },
      {
        ...common,
        typeName: 'Size',
        outFile: 'types/size.d.ts',
        exportName: 'size',
      },
      {
        ...common,
        typeName: 'Value',
        outFile: 'types/value.d.ts',
        exportName: ['default', 'size', 'size'],
      },
      {
        ...common,
        typeName: 'Props',
        outFile: 'types/props.d.ts',
        exportName: 'Options',
        exportKind: 'type',
      },
    ],
    root,
  )

  function read(name: string) {
    return readFileSync(join(root, 'types', name + '.d.ts'), 'utf8')
      .split('export type ')[1]
      ?.trim()
  }

  expect(read('item')).toBe(
    "Item = typeof import('../src/widgets/item').default",
  )
  expect(read('size')).toBe("Size = typeof import('../src/widgets/item').size")
  expect(read('value')).toBe(
    "Value =\n  | typeof import('../src/widgets/item').default\n  | typeof import('../src/widgets/item').size",
  )
  expect(read('props')).toBe("Props = import('../src/widgets/item').Options")
})

it('validates all declaration groups before writing any output', () => {
  const root = fixture()
  const base = {
    scanDir: 'src/widgets',
    include: '*.ts',
    typeName: 'Item',
    outFile: 'item.d.ts',
  }
  const output = join(root, base.outFile)

  writeFileSync(output, 'original')
  expect(() =>
    generateTypeDeclarations([base, { ...base, outFile: output }], root),
  ).toThrow(/Duplicate type name "Item"/)

  for (const exportName of ['', 'not-valid', []]) {
    expect(() =>
      generateTypeDeclarations(
        [base, { ...base, outFile: 'other.d.ts', exportName }],
        root,
      ),
    ).toThrow(/export name/)
  }

  expect(readFileSync(output, 'utf8')).toBe('original')
})

it('groups equivalent output paths and preserves sibling types when a source disappears', () => {
  const root = fixture()
  const outFile = 'src/types/shared.d.ts'
  const output = join(realpathSync(root), outFile)
  const item = join(root, 'src/widgets/item.ts')
  const groups = [
    { scanDir: 'src/widgets', include: '*.ts', typeName: 'Widget', outFile },
    {
      scanDir: 'src/widgets/nested',
      include: '*.ts',
      typeName: 'Size',
      exportName: 'size',
      outFile: output,
    },
    {
      scanDir: 'src/widgets/nested',
      include: '*.ts',
      typeName: 'Options',
      exportName: 'Props',
      exportKind: 'type',
      outFile: 'src/./types/shared.d.ts',
    },
    {
      scanDir: 'src/widgets',
      include: '*.ts',
      typeName: 'Widget',
      outFile: 'other.d.ts',
    },
  ] as const

  writeFileSync(item, 'export default 1')
  writeFileSync(
    join(root, 'src/widgets/nested/config.ts'),
    'export const size = 2; export interface Props {}',
  )
  generateTypeDeclarations(groups, root)
  const initial = readFileSync(output, 'utf8')

  expect(initial.match(/Generated by/g)).toHaveLength(1)
  expect(initial.match(/export type .+/g)).toEqual([
    "export type Widget = typeof import('../widgets/item').default",
    "export type Size = typeof import('../widgets/nested/config').size",
    "export type Options = import('../widgets/nested/config').Props",
  ])
  expect(readFileSync(join(root, 'other.d.ts'), 'utf8')).toContain(
    'export type Widget =',
  )
  utimesSync(output, 1, 1)
  generateTypeDeclarations(groups, root)
  expect(statSync(output).mtimeMs).toBe(1000)
  rmSync(item)
  generateTypeDeclarations(groups, root)
  expect(readFileSync(output, 'utf8')).toBe(
    initial.replace("typeof import('../widgets/item').default", 'never'),
  )
})

it('inherits declaration defaults and replaces group options without affecting siblings', () => {
  const root = fixture()
  const config = {
    scanDir: 'src/widgets',
    include: ['**/*.ts'],
    exclude: ['**/*.test.ts'],
    alias: '@/widgets',
    exportName: 'size',
    outFile: 'types/widgets.d.ts',
    groups: [
      { typeName: 'Size' },
      {
        typeName: 'Props',
        scanDir: 'src/widgets/nested',
        include: 'item.test.ts',
        exclude: [],
        alias: false,
        exportName: 'Options',
        exportKind: 'type',
        outFile: 'other.d.ts',
      },
      { typeName: 'Widget', include: 'nested/*.ts', exportName: 'default' },
    ],
  } as const

  for (const file of ['base.ts', 'nested/item.ts', 'nested/item.test.ts']) {
    writeFileSync(join(root, 'src/widgets', file), '')
  }

  generateTypeDeclarations(config, root)
  const shared = readFileSync(join(root, config.outFile), 'utf8')

  expect(shared).toContain("typeof import('@/widgets/base').size")
  expect(shared).toContain("typeof import('@/widgets/nested/item').size")
  expect(shared).toContain(
    "Widget = typeof import('@/widgets/nested/item').default",
  )
  expect(shared).not.toContain('item.test')
  expect(shared).not.toContain('Props')
  expect(readFileSync(join(root, 'other.d.ts'), 'utf8')).toContain(
    "Props = import('./src/widgets/nested/item.test').Options",
  )
})

it('checks required fields and duplicate names after merging defaults', () => {
  const root = fixture()
  const common = { scanDir: 'src/widgets', outFile: 'items.d.ts' }
  const group = { typeName: 'Item', include: '*.ts' }

  expect(() =>
    generateTypeDeclarations(
      { ...common, groups: [group, { typeName: 'Other' }] },
      root,
    ),
  ).toThrow('Missing include for Other')
  expect(() =>
    generateTypeDeclarations(
      { ...common, groups: [group, { ...group, outFile: './items.d.ts' }] },
      root,
    ),
  ).toThrow('Duplicate type name "Item"')
})

it('uses object keys as type names in declaration order and applies defaults', () => {
  const root = fixture()
  const defaults = {
    scanDir: 'src/widgets',
    include: '*.ts',
    alias: '@/widgets',
    outFile: 'widgets.d.ts',
  }

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    'export default 1; export const size = 2',
  )
  generateTypeDeclarations(
    {
      ...defaults,
      groups: {
        Widget: {},
        Size: { exportName: 'size' },
        Empty: { include: 'nested/*.ts', outFile: 'empty.d.ts' },
      },
    },
    root,
  )

  expect(
    readFileSync(join(root, defaults.outFile), 'utf8').match(/export type .+/g),
  ).toEqual([
    "export type Widget = typeof import('@/widgets/item').default",
    "export type Size = typeof import('@/widgets/item').size",
  ])
  expect(readFileSync(join(root, 'empty.d.ts'), 'utf8')).toContain(
    'export type Empty = never',
  )
  expect(() =>
    generateTypeDeclarations({ ...defaults, groups: { 'bad-name': {} } }, root),
  ).toThrow('Invalid type name: bad-name')
})

it('expands string and array shorthand as include overrides alongside full groups', () => {
  const root = fixture()
  const defaults = {
    scanDir: 'src/widgets',
    alias: '@/widgets',
    include: 'item.ts',
    outFile: 'widgets.d.ts',
  }
  const output = join(root, defaults.outFile)
  const patterns = ['*.ts', 'nested/*.ts'] as const

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    'export default 1; export const size = 2',
  )
  writeFileSync(join(root, 'src/widgets/nested/other.ts'), 'export default 3')
  generateTypeDeclarations(
    {
      ...defaults,
      groups: {
        Other: 'nested/*.ts',
        All: patterns,
        Size: { exportName: 'size' },
      },
    },
    root,
  )
  const shorthand = readFileSync(output, 'utf8')

  generateTypeDeclarations(
    {
      ...defaults,
      groups: {
        Other: { include: 'nested/*.ts' },
        All: { include: patterns },
        Size: { exportName: 'size' },
      },
    },
    root,
  )
  expect(shorthand).toBe(readFileSync(output, 'utf8'))
  expect(() =>
    generateTypeDeclarations({ ...defaults, groups: { Empty: [] } }, root),
  ).toThrow('Missing include for Empty')
})

it('overrides the inherited export only for patterns with a # suffix', () => {
  const root = fixture()
  const defaults = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
    exportName: 'size',
  }

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    'export const size = 1, label = "test"',
  )
  generateTypeDeclarations(
    {
      ...defaults,
      groups: { Label: '*.ts#label', Size: 'item.ts' },
    },
    root,
  )

  expect(
    readFileSync(join(root, defaults.outFile), 'utf8').match(/export type .+/g),
  ).toEqual([
    "export type Label = typeof import('@/widgets/item').label",
    "export type Size = typeof import('@/widgets/item').size",
  ])

  for (const pattern of [
    'item.ts#',
    'item.ts#bad-name',
    'item.ts#size#label',
  ]) {
    expect(() =>
      generateTypeDeclarations(
        { ...defaults, groups: { Item: pattern } },
        root,
      ),
    ).toThrow('Invalid export name for Item')
  }

  expect(() =>
    generateTypeDeclarations({ ...defaults, groups: { Item: '#size' } }, root),
  ).toThrow('Missing include for Item')
})

it('unions only the exports selected by each shorthand pattern and deduplicates overlaps', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
    exclude: ['**/*.test.ts'],
    exportName: 'size',
    groups: {
      Value: ['*.ts#label', 'item.ts', 'item.ts#label', 'nested/*.ts#color'],
    },
  } as const

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    'export const size = 1, label = "item"',
  )
  writeFileSync(
    join(root, 'src/widgets/nested/theme.ts'),
    'export const color = "red"',
  )
  writeFileSync(join(root, 'src/widgets/nested/theme.test.ts'), '')
  generateTypeDeclarations(options, root)

  expect(
    readFileSync(join(root, options.outFile), 'utf8').split('export type ')[1],
  ).toBe(
    [
      'Value =',
      "  | typeof import('@/widgets/item').label",
      "  | typeof import('@/widgets/item').size",
      "  | typeof import('@/widgets/nested/theme').color",
      '',
    ].join('\n'),
  )

  expect(() =>
    generateTypeDeclarations(
      {
        ...options,
        groups: { Value: ['item.ts', 'missing.ts#bad-name'] },
      },
      root,
    ),
  ).toThrow('Invalid export name for Value')
})

it('selects comma-separated exports in order for single and array shorthand', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
  }

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    'export const size = 1, label = "item"',
  )

  for (const Value of [
    'item.ts#size,label',
    ['*.ts#size, label, size', 'item.ts#label'],
  ]) {
    generateTypeDeclarations({ ...options, groups: { Value } }, root)
    expect(
      readFileSync(join(root, options.outFile), 'utf8').split(
        'export type ',
      )[1],
    ).toBe(
      "Value =\n  | typeof import('@/widgets/item').size\n  | typeof import('@/widgets/item').label\n",
    )
  }

  for (const names of [',size', 'size,', 'size, ,label', 'size,bad-name']) {
    expect(() =>
      generateTypeDeclarations(
        { ...options, groups: { Value: 'item.ts#' + names } },
        root,
      ),
    ).toThrow('Invalid export name for Value')
  }
})

it('applies #type: to each selected type without changing adjacent value imports', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
    exportKind: 'value',
    groups: {
      Options: 'query.ts#type:QueryOptions',
      Mixed: [
        '*.ts#type:QueryOptions, Item',
        'query.ts#Item',
        'query.ts#type:Item',
      ],
    },
  } as const

  writeFileSync(
    join(root, 'src/widgets/query.ts'),
    'export interface QueryOptions {}\nexport class Item {}',
  )
  generateTypeDeclarations(options, root)
  const output = readFileSync(join(root, options.outFile), 'utf8')

  expect(output).toContain(
    "export type Options = import('@/widgets/query').QueryOptions",
  )
  expect(output.split('export type Mixed =')[1]).toBe(
    [
      '',
      "  | import('@/widgets/query').QueryOptions",
      "  | import('@/widgets/query').Item",
      "  | typeof import('@/widgets/query').Item",
      '',
    ].join('\n'),
  )

  for (const name of ['', 'Bad-Name', 'QueryOptions,']) {
    expect(() =>
      generateTypeDeclarations(
        { ...options, groups: { Options: 'query.ts#type:' + name } },
        root,
      ),
    ).toThrow('Invalid export name for Options')
  }
})

it('mixes value and type exports from one path in the same order as separate patterns', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
  }
  const generate = (Mixed: string | string[]) => {
    generateTypeDeclarations({ ...options, groups: { Mixed } }, root)

    return readFileSync(join(root, options.outFile), 'utf8')
  }

  writeFileSync(
    join(root, 'src/widgets/query.ts'),
    'export const DEFAULT_CONTROLS = {}; export interface QueryOptions {}\nexport class Item {}',
  )
  expect(generate('query.ts#DEFAULT_CONTROLS,type:QueryOptions')).toBe(
    generate(['query.ts#DEFAULT_CONTROLS', 'query.ts#type:QueryOptions']),
  )
  expect(generate(['*.ts#DEFAULT_CONTROLS, type:Item, Item, type:Item'])).toBe(
    generate([
      'query.ts#DEFAULT_CONTROLS',
      'query.ts#type:Item',
      'query.ts#Item',
    ]),
  )
  expect(generate('query.ts#type:QueryOptions,value:Item')).toBe(
    generate(['query.ts#type:QueryOptions', 'query.ts#Item']),
  )
  expect(() => generate('query.ts#Item,type:')).toThrow(
    'Invalid export name for Mixed',
  )
})

it('collects wildcard values and types without executing modules or duplicating members', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
    groups: {
      Values: 'item.ts#*',
      Types: 'item.ts#type:*',
      Mixed: ['item.ts#*,type:*', '*.ts#Key'],
    },
  }

  writeFileSync(
    join(root, 'src/widgets/item.ts'),
    `
    throw new Error('must not run')
    const hidden = 1
    export { hidden as count }
    export default class Item {}
    export enum Key { One }
    export function run() {}
    export interface Options {}
    export type Size = number
  `,
  )
  generateTypeDeclarations(options, root)
  const output = readFileSync(join(root, options.outFile), 'utf8')
  const values = ['Key', 'count', 'default', 'run'].map(
    name => "typeof import('@/widgets/item')." + name,
  )
  const types = ['Key', 'Options', 'Size', 'default'].map(
    name => "import('@/widgets/item')." + name,
  )

  expect(output.split('export type Values =')[1]?.split('\n\n')[0]).toBe(
    '\n  | ' + values.join('\n  | '),
  )
  expect(output.split('export type Types =')[1]?.split('\n\n')[0]).toBe(
    '\n  | ' + types.join('\n  | '),
  )
  expect(output.split('export type Mixed =')[1]?.trimEnd()).toBe(
    '\n  | ' + [...values, ...types].join('\n  | '),
  )
  expect(output).not.toContain('.hidden')
})

it('resolves named, star and type-only re-exports and refreshes wildcard names', () => {
  const root = fixture()
  const options = {
    scanDir: 'src/widgets',
    outFile: 'widgets.d.ts',
    alias: '@/widgets',
    groups: { Values: 'index.ts#*', Types: 'index.ts#type:*' },
  }
  const source = join(root, 'src/widgets/nested/item.ts')
  const generate = () => {
    generateTypeDeclarations(options, root)

    return readFileSync(join(root, options.outFile), 'utf8')
  }

  writeFileSync(source, 'export const size = 2; export interface Props {}')
  writeFileSync(
    join(root, 'src/widgets/nested/types.ts'),
    'export class Model {}; export const skip = 1',
  )
  writeFileSync(
    join(root, 'src/widgets/index.ts'),
    `
    export * from './nested/item'
    export type * from './nested/types'
    export { size as width } from './nested/item'
    export type { Model as Data } from './nested/types'
  `,
  )
  const output = generate()

  expect(output.match(/(?:typeof )?import\('[^']+'\)\.\w+/g)).toEqual([
    "typeof import('@/widgets/index').size",
    "typeof import('@/widgets/index').width",
    "import('@/widgets/index').Data",
    "import('@/widgets/index').Model",
    "import('@/widgets/index').Props",
  ])
  writeFileSync(source, 'export const height = 1')
  writeFileSync(
    join(root, 'src/widgets/index.ts'),
    "export * from './nested/item'",
  )
  expect(generate()).toContain(
    "export type Values = typeof import('@/widgets/index').height",
  )
  expect(generate()).toContain('export type Types = never')
})

it('instantiates required generic parameters and preserves optional defaults in wildcard types', () => {
  const root = fixture()

  writeFileSync(
    join(root, 'src/widgets/generic.ts'),
    `
    export type Pair<A, B = number> = [A, B]
    export interface Box<T extends string> { item: T }
    export class Item<T = string> {}
  `,
  )
  generateTypeDeclarations(
    {
      scanDir: 'src/widgets',
      outFile: 'types.d.ts',
      groups: { Types: '*.ts#type:*' },
    },
    root,
  )
  const output = readFileSync(join(root, 'types.d.ts'), 'utf8')

  expect(output).toContain('.Pair<any>')
  expect(output).toContain('.Box<any>')
  expect(output).toContain('.Item\n')
})

it('reuses unrelated wildcard modules across transitive dependency changes and root updates', () => {
  const root = fixture()
  const entry = join(root, 'entry.ts')
  const bridge = join(root, 'bridge.ts')
  const leaf = join(root, 'leaf.ts')
  const other = join(root, 'other.ts')
  const roots = new Set([entry, other])
  const collect = createExportCache()

  writeFileSync(entry, "export * from './bridge'")
  writeFileSync(bridge, "export * from './leaf'")
  writeFileSync(leaf, 'export const first = 1')
  writeFileSync(other, 'export const stable = 2')
  const initial = collect(roots)

  expect(initial.modules.get(entry)?.values).toEqual(['first'])
  expect(collect(roots).modules.get(entry)).toBe(initial.modules.get(entry))
  writeFileSync(leaf, 'export interface Second {}')
  const edited = collect(roots, leaf)

  expect(edited.modules.get(entry)?.types).toEqual(['Second'])
  expect(edited.modules.get(other)).toBe(initial.modules.get(other))
  rmSync(leaf)
  const deleted = collect(roots, leaf)

  expect(deleted.modules.get(entry)?.types).toEqual([])
  expect(deleted.dependencies.has(leaf)).toBe(true)
  writeFileSync(leaf, 'export const third = 3')
  const restored = collect(roots, leaf)

  expect(restored.modules.get(entry)?.values).toEqual(['third'])
  expect(restored.modules.get(other)).toBe(initial.modules.get(other))
  roots.delete(entry)
  const reduced = collect(roots, entry)

  expect(reduced.modules.has(entry)).toBe(false)
  expect(reduced.dependencies.has(leaf)).toBe(false)
  expect(reduced.modules.get(other)).toBe(initial.modules.get(other))
  roots.add(entry)
  expect(collect(roots, entry).modules.get(entry)?.values).toEqual(['third'])
})

it('updates dependency edges and respects independent tsconfig caches', () => {
  const root = fixture()
  const config = join(root, 'tsconfig.json')
  const entry = join(root, 'index.ts')
  const other = join(root, 'src/widgets/index.ts')
  const a = join(root, 'a.ts')
  const b = join(root, 'b.ts')
  const collect = createExportCache()
  const roots = new Set([entry, other])
  const use = (name: string) =>
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: { paths: { '@source': ['./' + name + '.ts'] } },
      }),
    )

  use('a')
  writeFileSync(join(root, 'src/widgets/tsconfig.json'), '{}')
  writeFileSync(other, 'export const other = 1')
  writeFileSync(entry, "export * from '@source'")
  writeFileSync(a, 'export const first = 1')
  writeFileSync(b, 'export const second = 2')
  const initial = collect(roots)

  expect(initial.modules.get(entry)?.values).toEqual(['first'])
  use('b')
  const switched = collect(roots, config)

  expect(switched.modules.get(entry)?.values).toEqual(['second'])
  expect(switched.modules.get(other)).toBe(initial.modules.get(other))
  expect(switched.dependencies.has(a)).toBe(false)
  writeFileSync(a, 'export const unrelated = 1')
  expect(collect(roots, a).modules.get(entry)).toBe(switched.modules.get(entry))
  writeFileSync(entry, "export * from './a'")
  const updated = collect(roots, entry)

  expect(updated.modules.get(entry)?.values).toEqual(['unrelated'])
  expect(updated.dependencies.has(b)).toBe(false)
  expect(updated.modules.get(other)).toBe(initial.modules.get(other))
})

it('restores valid export snapshots and invalidates only entries affected while offline', () => {
  const root = fixture()
  const dir = join(root, '.cache')
  const a = join(root, 'a.ts')
  const b = join(root, 'b.ts')
  const source = join(root, 'source.ts')
  const roots = new Set([a, b])
  const start = () =>
    createDeclarationCache(dir, root, { groups: { All: '*.ts#*' } })

  writeFileSync(a, "export * from './source'")
  writeFileSync(b, 'export const stable = 1')
  writeFileSync(source, 'export const before = 1')
  const initial = start()

  createExportCache(initial)(roots)
  initial.flush(roots)
  const warm = start()
  const collect = createExportCache(warm)
  const cached = collect(roots)

  expect(cached.modules.get(a)).toBe(warm.restore(a)?.exports)
  expect(cached.modules.get(a)?.values).toEqual(['before'])
  expect(cached.dependencies.has(source)).toBe(true)
  warm.flush(roots)
  writeFileSync(source, 'export const after = 1')
  const updated = collect(roots, source)

  expect(updated.modules.get(a)?.values).toEqual(['after'])
  expect(updated.modules.get(b)).toBe(cached.modules.get(b))
  warm.flush(roots)
  expect(start().restore(a)?.exports.values).toEqual(['after'])
  rmSync(source)
  const restart = start()

  expect(restart.restore(a)).toBeUndefined()
  expect(restart.restore(b)?.exports.values).toEqual(['stable'])
  createExportCache(restart)(roots)
  restart.flush(roots)
  writeFileSync(source, 'export const restored = 1')
  expect(start().restore(a)).toBeUndefined()
  expect(createDeclarationCache(dir, root, {}).restore(b)).toBeUndefined()
})

it('reuses directory matches, detects nested additions and tolerates damaged cache files', () => {
  const root = fixture()
  const dir = join(root, '.cache')
  const src = join(root, 'src')
  const added = join(src, 'widgets/nested/added.ts')
  const patterns = ['**/*.ts']
  const start = () => createDeclarationCache(dir, root, {})
  const initial = start()

  initial.match(src, patterns, () => [], false)
  initial.flush(new Set())
  expect(
    start().match(
      src,
      patterns,
      () => {
        throw new Error('unexpected scan')
      },
      false,
    ),
  ).toEqual([])
  writeFileSync(added, 'export default 1')
  const restart = start()

  expect(restart.match(src, patterns, () => [added], false)).toEqual([added])
  restart.flush(new Set())
  const folder = join(dir, 'type-declarations')

  writeFileSync(join(folder, readdirSync(folder)[0]!), 'corrupt')
  expect(start().match(src, patterns, () => [], false)).toEqual([])
})

it('expires cache files by write time in a custom directory and preserves unrelated files', () => {
  const root = fixture()
  const dir = join(root, 'shared')
  const viteDir = join(root, '.vite')
  const source = join(root, 'source.ts')
  const roots = new Set([source])
  const start = (id: string, path = 'shared') =>
    createDeclarationCache(viteDir, root, { id }, { dir: path, maxAge: 60000 })

  writeFileSync(source, 'export const count = 1')
  const first = start('old')

  createExportCache(first)(roots)
  first.flush(roots)
  const old = readdirSync(dir)[0]!

  expect(start('old', dir).restore(source)?.exports.values).toEqual(['count'])
  const current = start('current')

  createExportCache(current)(roots)
  current.flush(roots)
  const other = 'a'.repeat(64) + '.cache'

  writeFileSync(join(dir, other), 'other tool')
  utimesSync(join(dir, other), 1, 1)
  utimesSync(join(dir, old), 1, 1)
  expect(start('current').restore(source)?.exports.values).toEqual(['count'])
  expect(readdirSync(dir)).not.toContain(old)
  expect(readFileSync(join(dir, other), 'utf8')).toBe('other tool')
  expect(start('old').restore(source)).toBeUndefined()
})

it('rejects invalid expiration and directory options before cleaning caches', () => {
  const root = fixture()

  for (const maxAge of [0, -1, Number.NaN, Infinity]) {
    expect(() => createDeclarationCache(root, root, {}, { maxAge })).toThrow(
      'cache.maxAge',
    )
  }

  expect(() => createDeclarationCache(root, root, {}, { dir: ' ' })).toThrow(
    'cache.dir',
  )
})
