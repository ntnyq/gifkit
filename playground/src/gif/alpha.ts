import type { GifColorOptions, GifDither } from '@ntnyq/gifkit'

/**
 * Convert transparency controls into GIF encoder options.
 * @param threshold - Alpha cutoff
 * @param dither - Alpha diffusion kernel
 * @param matte - Hex background color
 * @param raw - Whether to preserve source RGB values
 * @returns Alpha mapping options and RGB matte
 */
export function getAlphaOptions(
  threshold: number,
  dither: GifDither,
  matte: string,
  raw: boolean,
): GifColorOptions {
  const rgb = Number.parseInt(matte.slice(1), 16)

  return {
    alphaThreshold: threshold,
    alphaDither: dither,
    premultipliedAlpha: raw,
    matte: [rgb >> 16, (rgb >> 8) & 255, rgb & 255],
  }
}

// Feather the edge of a circular scene so the sample includes every alpha level.

/**
 * Feather a circular scene to demonstrate partial transparency.
 * @param image - Source RGBA pixels
 * @returns The same image with updated alpha values
 */
export function feather(image: ImageData) {
  const { width, height, data } = image

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - width / 2, y - height / 2) / height

      data[4 * (x + y * width) + 3] = (255 * (0.49 - distance)) / 0.16
    }
  }

  return image
}

/**
 * Composite straight-alpha pixels onto white in place.
 * @param image - Source RGBA pixels
 * @returns An opaque frame
 */
export function flatten(image: ImageData) {
  const { data } = image

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255

    for (let channel = i; channel < i + 3; channel++) {
      data[channel] = data[channel]! * alpha + 255 * (1 - alpha)
    }

    data[i + 3] = 255
  }

  return image
}
