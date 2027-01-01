import {
  DITHERS,
  GIF_LIMITS,
  PREVIEW_BACKGROUNDS,
  SCENES,
  SELECT_OPTIONS,
} from './studio'

/**
 * Initial values for the editable controls, including inactive fields on reset.
 */
export const DEFAULT_SETTINGS_CONTROLS = {
  workers: 2,
  stage: 'display',
  variant: 0,
  fit: 'contain',
  direction: 'forward',
  speed: 1,
  scale: 100,
  delay: 150,
  cycles: 0,
}

/** Source-specific edits survive a settings reset. */
export const DEFAULT_CONTROLS = {
  ...DEFAULT_SETTINGS_CONTROLS,
  columns: 4,
  rows: 3,
  gap: 0,
  count: 0,
  from: 1,
  to: 0,
  start: 0,
  end: 2,
  order: '',
}

/**
 * Presentation defaults shared by the preview and the URL codec.
 */
export const DEFAULT_PREVIEW = { split: 50, zoom: 1, background: '' }

/**
 * Convert a display name to a stable URL segment.
 *
 * @param name - Display name
 * @returns Lowercase hyphenated identifier
 */
export function getSlug(name: string) {
  return name.toLowerCase().replaceAll(' ', '-')
}

/**
 * Numeric input limits shared with the corresponding form fields.
 */
export const LIMITS = {
  fps: { min: 1, max: 30 },
  comparisonFps: { min: 2, max: 15 },
  threshold: { min: 0, max: 255 },
  split: { min: 0, max: 100 },
  cycles: { min: 0, max: 65535 },
  delay: { min: 10, max: 60000 },
  columns: { min: 1, max: 64 },
  rows: { min: 1, max: 64 },
  gap: { min: 0, max: 64 },
  count: { min: 0, max: GIF_LIMITS.maxFrames },
  from: { min: 1, max: GIF_LIMITS.maxFrames },
  to: { min: 0, max: GIF_LIMITS.maxFrames },
  time: { min: 0, max: 86400 },
} as const

/**
 * Bidirectional conversion for a single supported query key.
 */
export interface QueryRule {
  omitForLocalFile?: boolean
  parse: (raw: string) => string | number | boolean | string[] | undefined
  format?: (value: unknown) => string
}

/**
 * Accept a number within the given inclusive bounds.
 *
 * @param range - Inclusive limits
 * @param fractional - Allow fractional seconds
 * @returns Numeric query rule
 */
export function numeric(
  range: { min: number; max: number },
  fractional = false,
) {
  return {
    ...range,
    parse(raw: string) {
      const value = Number(raw)

      return raw.trim() &&
        Number.isFinite(value) &&
        (fractional || Number.isInteger(value)) &&
        value >= range.min &&
        value <= range.max
        ? value
        : undefined
    },
  }
}

/**
 * Match a URL token to its original string or numeric option.
 *
 * @param options - Allowed values
 * @param format - Convert a value to its URL token
 * @returns Enumerated query rule
 */
export function choice<T extends string | number>(
  options: readonly T[],
  format: (value: unknown) => string = String,
) {
  return {
    options,
    format,
    parse: (raw: string) => options.find(value => format(value) === raw),
  }
}

/**
 * Encode booleans as the original numeric URL flags.
 */
const FLAG = {
  format: (value: unknown) => String(Number(value)),
  parse(raw: string) {
    return raw === '1' ? true : raw === '0' ? false : undefined
  },
}

/**
 * Shared encoding fields and example-specific groups.
 */
export const QUERY = {
  scene: choice(SCENES, value => getSlug(String(value))),
  dither: choice(DITHERS),
  loop: FLAG,
  optimize: FLAG,
  split: numeric(LIMITS.split),
  zoom: choice(SELECT_OPTIONS.zoom),
  workers: choice(SELECT_OPTIONS.workers),
  stage: choice(SELECT_OPTIONS.stage),
  fit: choice(SELECT_OPTIONS.fit),
  scale: choice(SELECT_OPTIONS.scale),
  video: {
    start: { ...numeric(LIMITS.time, true), omitForLocalFile: true },
    end: { ...numeric(LIMITS.time, true), omitForLocalFile: true },
  },
  playback: {
    direction: choice(SELECT_OPTIONS.direction),
    speed: choice(SELECT_OPTIONS.speed),
    cycles: numeric(LIMITS.cycles),
  },
  trim: {
    from: { ...numeric(LIMITS.from), omitForLocalFile: true },
    to: { ...numeric(LIMITS.to), omitForLocalFile: true },
  },
  sheet: {
    columns: numeric(LIMITS.columns),
    rows: numeric(LIMITS.rows),
    gap: numeric(LIMITS.gap),
    count: numeric(LIMITS.count),
    delay: numeric(LIMITS.delay),
  },
  alpha: {
    threshold: numeric(LIMITS.threshold),
    alphaDither: choice(DITHERS),
    matte: {
      parse: (raw: string) => (/^#[a-f\d]{6}$/i.test(raw) ? raw : undefined),
    },
    raw: FLAG,
    background: choice(Object.values(PREVIEW_BACKGROUNDS)),
  },
  palette: {
    parse(raw: string) {
      return /^[a-f\d]{6}(?:-[a-f\d]{6}){0,63}$/i.test(raw)
        ? raw.split('-').map(hex => '#' + hex)
        : undefined
    },
    format(value: unknown) {
      return Array.isArray(value)
        ? value.map(hex => String(hex).slice(1)).join('-')
        : ''
    },
  },
  order: {
    omitForLocalFile: true,
    parse(raw: string) {
      const pairs = raw.split('-', LIMITS.count.max + 1)

      if (pairs.length > LIMITS.count.max) {
        return undefined
      }

      return pairs.every(pair => {
        const match = /^(\d{1,3}):(\d{1,5})$/.exec(pair)

        return (
          match &&
          Number(match[1]) < LIMITS.count.max &&
          Number(match[2]) <= LIMITS.delay.max
        )
      })
        ? raw
        : undefined
    },
  },
}
