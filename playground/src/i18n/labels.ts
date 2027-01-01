/**
 * Supported locales with native menu labels.
 */
export const LOCALES = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
}

/**
 * Algorithm names matching the dither options.
 */
export const DITHER_LABELS = ['None', 'Floyd–Steinberg', 'Atkinson', 'Stucki']

/**
 * Translation keys for built-in scenes.
 */
export const SCENE_KEYS = {
  'Pixel Sunset': 'scene.sunset',
  Orbit: 'scene.orbit',
  'Color Waves': 'scene.waves',
}

/**
 * Translation keys for preview modes.
 */
export const VIEW_KEYS = {
  Original: 'view.original',
  Split: 'view.split',
  Composite: 'view.composite',
  Patch: 'view.patch',
  Compare: 'view.compare',
}

/**
 * Translation keys for benchmark rows.
 */
export const METHOD_KEYS = {
  'Main thread': 'bench.main',
  'Single worker': 'bench.single',
  'Parallel workers': 'bench.parallel',
  'Two-pass': 'bench.twoPass',
  Streaming: 'bench.streaming',
}
