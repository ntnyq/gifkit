/**
 * Creates the renderer extracted from gifenc's Canvas example
 */
export function sketch(): (frame: {
  context: CanvasRenderingContext2D
  width: number
  height: number
  playhead: number
}) => void
