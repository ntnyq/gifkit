import type { SCENES, DITHERS, METHODS } from '@/config/studio'
import type { runJob } from '@/gif/codec'
import type { LOCALES } from '@/i18n/labels'
import type { Example } from './playground.generated'

/**
 * Shareable playground control values.
 */
export type { Controls } from './playground.generated'

/**
 * Name of a playground example.
 */
export type Mode = Example['name']

/**
 * Name of a built-in animation.
 */
export type Scene = (typeof SCENES)[number]

/**
 * Dithering mode for color or alpha channels.
 */
export type Dither = (typeof DITHERS)[number]

/**
 * Supported translation locale.
 */
export type Locale = keyof typeof LOCALES

/**
 * Encoding method used by a benchmark row.
 */
export type Method = (typeof METHODS)[number]

/**
 * Timing and output statistics for a single run.
 */
export interface BenchRow {
  method: Method
  ms: number
  bytes: number
  fps: number
  maxGap: number
}

/**
 * Unmodified image and display duration in milliseconds.
 */
export interface InputFrame {
  image: ImageData
  delay: number
}

/**
 * Input transferred to the playground encoding worker.
 */
export interface GifJob {
  mode: Mode
  scene: Scene
  width: number
  fps: number
  colors: number
  loop: boolean
  dither: Dither
  optimize: boolean
  palette: string[]
  file?: ArrayBuffer
  image?: ImageData
  threshold?: number
  alphaDither?: Dither
  matte?: string
  raw?: boolean
  clip?: {
    images: ImageData[]
    durationMs: number
    delays?: number[]
    cycles?: number
  }
}

/**
 * Worker input without the Vue components attached to an example.
 */
export interface EncoderRequest {
  job: GifJob
  capabilities: Example['capabilities']
}

/**
 * Output of the encoding worker.
 */
export type GifResult = ReturnType<typeof runJob>
