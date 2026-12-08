import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [gifenc, destination] = process.argv.slice(2)

if (!gifenc || !destination) {
  throw new Error(
    'Usage: node tests/upstream/prepare-browser.ts <gifenc checkout> <Vite consumer directory>',
  )
}

const example = await readFile(join(gifenc, 'test', 'encode_web.html'), 'utf8')
const start = example.indexOf('function sketch()')
const end = example.indexOf('</script>', start)

assert.ok(start >= 0 && end > start, 'Could not find the pinned Canvas sketch')
await mkdir(join(destination, 'public'), { recursive: true })
await writeFile(
  join(destination, 'sketch.js'),
  `export ${example.slice(start, end).trim()}\n`,
)
await Promise.all([
  copyFile(
    new URL('./browser.ts', import.meta.url),
    join(destination, 'upstream.ts'),
  ),
  copyFile(
    new URL('./sketch.d.ts', import.meta.url),
    join(destination, 'sketch.d.ts'),
  ),
  copyFile(
    new URL('./upstream-worker.d.ts', import.meta.url),
    join(destination, 'upstream-worker.d.ts'),
  ),
])
await copyFile(
  join(gifenc, 'test', 'fixtures', '007-transparent.png'),
  join(destination, 'public', '007-transparent.png'),
)
await writeFile(
  join(destination, 'upstream.html'),
  `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>gifkit upstream verification</title></head>
<body><output>Running</output><script type="module" src="./upstream.ts"></script></body>
</html>
`,
)
