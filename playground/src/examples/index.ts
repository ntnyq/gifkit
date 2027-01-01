import type { Example } from '@/types/playground.generated'

/**
 * Load configuration eagerly while keeping each settings component lazy.
 */
const modules = import.meta.glob<Example>('./*.example.ts', {
  eager: true,
  import: 'default',
})

/**
 * The lowest order in each group determines its position in the sidebar.
 * Names break ties independently of the file discovery order.
 */
const ordered = Object.values(modules).toSorted(
  (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'en'),
)

/**
 * Group examples without maintaining a second list of group names.
 */
export const EXAMPLES = ordered.reduce<Record<string, Example[]>>(
  (groups, example) => {
    const items = (groups[example.group] ??= [])

    items.push(example)

    return groups
  },
  {},
)

/**
 * Routes follow the same order as the grouped sidebar.
 */
export const EXAMPLE_LIST = Object.values(EXAMPLES).flat()

/**
 * Require an explicit landing page independent of sidebar ordering.
 */
const defaults = EXAMPLE_LIST.filter(example => example.isDefault)

if (defaults.length !== 1) {
  throw new Error('Exactly one playground example must set isDefault.')
}

/**
 * Initial selection and redirect target for unmatched URLs.
 */
export const DEFAULT_MODE = defaults[0]!.name
