/**
 * Download a generated file and release its temporary object URL.
 * @param blob - File contents
 * @param name - Display name
 */
export function save(blob: Blob, name: string) {
  const link = document.createElement('a')

  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

/**
 * Export pixels and their frame number together, even during playback.
 * @param image - Pixels at the time of selection
 * @param index - Zero-based frame index
 */
export async function saveFrame(image: ImageData, index: number) {
  const canvas = new OffscreenCanvas(image.width, image.height)

  canvas.getContext('2d')!.putImageData(image, 0, 0)
  save(await canvas.convertToBlob(), 'frame-' + (index + 1) + '.png')
}
