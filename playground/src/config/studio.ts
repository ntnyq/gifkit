/** Pixel and frame limits shared by GIF planning and decoding. */
export const GIF_LIMITS = {
  maxCanvasPixels: 4000000,
  maxFrames: 500,
  maxDecodedPixels: 16000000,
  maxExtensionBytes: 1000000,
  maxExtensionBlocks: 10000,
} as const

/**
 * Error diffusion modes supported by the encoder.
 */
export const DITHERS = [
  'none',
  'floyd-steinberg',
  'atkinson',
  'stucki',
] as const

/**
 * Built-in procedural animation sources.
 */
export const SCENES = ['Pixel Sunset', 'Orbit', 'Color Waves'] as const

/**
 * Benchmark cases in execution order.
 */
export const METHODS = [
  'Main thread',
  'Single worker',
  'Parallel workers',
  'Two-pass',
  'Streaming',
] as const

/**
 * Frame disposal methods in comparison order.
 */
export const DISPOSALS = [
  'unspecified',
  'keep',
  'restore-background',
  'restore-previous',
] as const

/**
 * Palette strategies in comparison order.
 */
export const STRATEGIES = ['local', 'global', 'hybrid', 'shared'] as const

/**
 * Bundled sample video filenames by scene.
 */
export const CLIPS = {
  'Pixel Sunset': 'sunset',
  'Color Waves': 'waves',
  Orbit: 'orbit',
}

/**
 * Editable color presets for Palette Studio.
 */
export const PALETTES = {
  'Game Boy': ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  Mono: ['#151521', '#ffffff'],
  CGA: ['#000000', '#55ffff', '#ff55ff', '#ffffff'],
}

/**
 * Selectable values shared by the controls and the URL parser.
 */
export const SELECT_OPTIONS = {
  width: [160, 320, 480, 640],
  comparisonWidth: [160, 320],
  fit: ['contain', 'cover', 'stretch'],
  direction: ['forward', 'reverse', 'pingpong'],
  speed: [0.25, 0.5, 1, 1.5, 2, 4],
  scale: [25, 50, 75, 100, 150, 200],
  stage: ['before', 'display', 'after'],
  zoom: [1, 2, 4, 8],
  workers: [2, 3, 4, 6, 8],
} as const

/**
 * The empty value shows the checkerboard. Solid colors are shared by the
 * preview SVG and the URL query.
 */
export const PREVIEW_BACKGROUNDS = {
  checker: '',
  white: '#ffffff',
  black: '#000000',
  violet: '#6346e9',
} as const
