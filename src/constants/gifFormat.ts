/**
 * Maximum value of a GIF unsigned 16-bit field
 */
export const GIF_WORD_MAX = 0xff_ff

/**
 * GIF graphic-control disposal codes in wire order
 */
export const GIF_DISPOSALS = [
  /**
   * Disposal code 0. No disposal action is specified.
   */
  'unspecified',
  /**
   * Disposal code 1. Leave the displayed frame in place.
   */
  'keep',
  /**
   * Disposal code 2. Clear the frame rectangle to the background.
   */
  'restore-background',
  /**
   * Disposal code 3. Restore the frame rectangle saved before drawing.
   */
  'restore-previous',
] as const

/**
 * Starting row and stride of each GIF interlace pass
 */
export const GIF_INTERLACE_PASSES = [
  /**
   * First pass, starting at row 0 and advancing 8 rows.
   */
  [0, 8],
  /**
   * Second pass, starting at row 4 and advancing 8 rows.
   */
  [4, 8],
  /**
   * Third pass, starting at row 2 and advancing 4 rows.
   */
  [2, 4],
  /**
   * Fourth pass, starting at row 1 and advancing 2 rows.
   */
  [1, 2],
] as const
