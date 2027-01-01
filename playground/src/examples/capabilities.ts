/**
 * Derive shared UI and encoder behavior from each example's features.
 *
 * @param options - Features enabled for the example
 * @returns Serializable capabilities shared with the encoding worker
 */
export function defineCapabilities(options: {
  image?: 'dither' | 'palette' | 'alpha'
  editor?: 'sequence' | 'gif' | 'sheet'
  comparison?: 'disposal' | 'palette'
  isInspector?: boolean
  isOptimizer?: boolean
  isVideo?: boolean
  isBenchmark?: boolean
  canOptimize?: boolean
}) {
  const {
    image = null,
    editor = null,
    comparison = null,
    isInspector = false,
    isOptimizer = false,
    isVideo = false,
    isBenchmark = false,
    canOptimize = false,
  } = options

  return {
    image,
    editor,
    comparison,
    isInspector,
    isOptimizer,
    isVideo,
    isBenchmark,
    canOptimize,
    isStill: image !== null,
    canEdit: editor !== null,
    isComparison: comparison !== null,
    requiresClip: editor !== null || isVideo,
    usesGlobalPalette: image === 'palette' || isInspector || isOptimizer,
    maxColors: image === 'palette' ? 64 : 256,
  } as const
}
