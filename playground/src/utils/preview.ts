import type { GifRect, GifSize } from '@ntnyq/gifkit/decode'

/**
 * Select a built-in aspect ratio when it matches the image exactly.
 * @param canvas - Logical GIF screen dimensions
 * @returns Tailwind aspect ratio class
 */
export function previewAspect(canvas: GifSize) {
  const { width, height } = canvas

  if (width === height) {
    return 'aspect-square'
  }

  return width * 9 === height * 16 ? 'aspect-video' : 'aspect-auto'
}

/**
 * Map the GIF screen or a frame rectangle to SVG coordinates in source pixels.
 * @param area - Logical screen or frame bounds
 * @returns SVG geometry attributes
 */
export function frameRegion(area: GifSize | GifRect) {
  return {
    x: 'left' in area ? area.left : 0,
    y: 'top' in area ? area.top : 0,
    width: area.width,
    height: area.height,
  }
}

/**
 * Center the playhead within the current frame's share of the timeline.
 * @param index - Zero-based frame index
 * @param count - Total number of frames
 * @returns Horizontal position as a percentage
 */
export function playheadPosition(index: number, count: number) {
  return (100 * (index + 0.5)) / count + '%'
}
