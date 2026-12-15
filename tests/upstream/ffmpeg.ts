import { spawn } from 'node:child_process'
import { once } from 'node:events'

export async function* readRgba(
  file: string,
  width: number,
  height: number,
  inputOptions: string[] = [],
): AsyncGenerator<Uint8Array<ArrayBuffer>, void> {
  const process = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      ...inputOptions,
      '-i',
      file,
      '-an',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const exited = once(process, 'close')
  let pixels = new Uint8Array(width * height * 4)
  let offset = 0

  try {
    for await (const data of process.stdout) {
      const chunk: Buffer = data

      for (let from = 0; from < chunk.length;) {
        const length = Math.min(chunk.length - from, pixels.length - offset)

        pixels.set(chunk.subarray(from, from + length), offset)
        offset += length
        from += length

        if (offset === pixels.length) {
          yield pixels
          pixels = new Uint8Array(pixels.length)
          offset = 0
        }
      }
    }

    const [code] = await exited

    if (code !== 0 || offset !== 0) {
      throw new Error(
        `FFmpeg could not decode frames from ${file} (exit ${code})`,
      )
    }
  } finally {
    if (process.exitCode === null) {
      process.kill()
    }
  }
}

export const gifInput = ['-ignore_loop', '1', '-min_delay', '0']

export function compareRgba(
  expected: Uint8Array | Uint8ClampedArray,
  actual: Uint8Array | Uint8ClampedArray,
) {
  if (expected.length !== actual.length) {
    throw new Error('RGBA frame size differs')
  }

  let opaque = 0
  let alphaMismatches = 0
  let squaredError = 0

  for (let offset = 0; offset + 3 < expected.length; offset += 4) {
    if (expected[offset + 3] !== actual[offset + 3]) {
      alphaMismatches++
    }

    if (expected[offset + 3] !== 0) {
      opaque++

      for (let channel = 0; channel < 3; channel++) {
        squaredError +=
          (expected[offset + channel]! - actual[offset + channel]!) ** 2
      }
    }
  }

  return {
    opaque,
    alphaMismatches,
    squaredError,
  }
}
