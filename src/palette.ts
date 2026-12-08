export { mapGifPalette } from './core/palette/mapGifPalette'
export {
  applyPalette,
  nearestColor,
  nearestColorIndex,
  nearestColorIndexWithDistance,
  prequantize,
  snapColorsToPalette,
} from './core/palette/paletteColors'
export { quantize } from './core/palette/quantizeColors'
export { quantizeGifPalette } from './core/palette/quantizeGifPalette'
export type { GifBytes, GifDither, GifRgbaPixels, GifSize } from './types/gif'
export type {
  GifColorOptions,
  GifPalette,
  PaletteColor,
  PaletteFormat,
  PrequantizeOptions,
  QuantizeOptions,
  RgbColor,
  RgbaColor,
} from './types/palette'
