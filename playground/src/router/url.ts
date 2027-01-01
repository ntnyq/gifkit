import type { LocationQuery } from 'vue-router'
import {
  DEFAULT_CONTROLS,
  DEFAULT_PREVIEW,
  type QueryRule,
} from '@/config/query'
import { SCENES } from '@/config/studio'
import { EXAMPLE_LIST } from '@/examples'
import type { GifJob, Mode, Controls } from '@/types/studio'

export { getSlug } from '@/config/query'

/**
 * Look up a registered example by its route name.
 * @param mode - Selected example
 * @returns Configuration shared by the studio and router
 */
export function getExample(mode: Mode) {
  const example = EXAMPLE_LIST.find(item => item.name === mode)

  if (!example) {
    throw new Error(`Unknown playground example: ${mode}`)
  }

  return example
}

/**
 * Full state to restore even when an example supports only a subset of fields.
 */
type QueryState = {
  settings: Omit<GifJob, 'mode' | 'file' | 'image' | 'clip'>
  controls: Controls
  view: string
  split: number
  zoom: number
  background: string
}

/**
 * Supply independent defaults for parsing and for omitting unchanged values.
 * @param example - Selected example
 * @returns Initial shareable state
 */
function initialState(example: ReturnType<typeof getExample>): QueryState {
  return {
    settings: { ...example.defaults, scene: SCENES[0], palette: [] },
    controls: { ...DEFAULT_CONTROLS },
    view: example.views[0],
    ...DEFAULT_PREVIEW,
  }
}

/**
 * Resolve a registered URL key to its settings, controls or preview object.
 * @param state - Current state or defaults
 * @param key - Registered field name
 * @returns State object containing the field
 */
function fieldsFor(state: QueryState, key: string): Record<string, unknown> {
  if (key in state.settings) {
    return state.settings
  }

  return key in state.controls ? state.controls : state
}

/**
 * Restore supported URL fields, ignoring invalid or repeated values.
 * @param mode - Selected example
 * @param query - Query parameters supplied by the router
 * @returns Settings safe to restore without local files
 */
export function parseQuery(mode: Mode, query: LocationQuery) {
  const example = getExample(mode)
  const state = initialState(example)

  for (const [key, rule] of Object.entries(example.query)) {
    const raw = query[key]
    const value = typeof raw === 'string' ? rule.parse(raw) : undefined

    if (value !== undefined) {
      fieldsFor(state, key)[key] = value
    }
  }

  return state
}

/**
 * Serialize valid overrides with the same rules used to restore them.
 * @param mode - Selected example
 * @param state - Current studio settings and controls
 * @param localFile - Omit frame indices that depend on a local file
 * @returns Canonical shareable URL parameters
 */
export function buildQuery(mode: Mode, state: QueryState, localFile = false) {
  const example = getExample(mode)
  const initial = initialState(example)
  const params: Record<string, string> = {}
  const rules: Record<string, QueryRule> = example.query

  for (const [key, rule] of Object.entries(rules)) {
    if (localFile && rule.omitForLocalFile) {
      continue
    }

    const format = rule.format ?? String
    const raw = format(fieldsFor(state, key)[key])

    if (
      raw !== format(fieldsFor(initial, key)[key]) &&
      rule.parse(raw) !== undefined
    ) {
      params[key] = raw
    }
  }

  return params
}
