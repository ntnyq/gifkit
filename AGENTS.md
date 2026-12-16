# Repository Guidelines

## Project Structure

gifkit is a dependency-free TypeScript ESM library for encoding, decoding, and streaming GIFs in browsers and Node.js. Public entry points live in `src/index.ts`, `src/{decode,palette,browser}.ts`, and `src/worker/`. Keep GIF algorithms in `src/core/`, platform-specific code in `src/adapters/` and `src/worker/`, and shared types in `src/types/`.

Vitest suites live in `tests/`, compatibility scripts in `tests/upstream/`, benchmarks in `benchmarks/`, and API guides in `docs/`. CI and tag releases share the pinned upstream GIF and PNG fixtures in `.github/workflows/compatibility.yml`. The build generates `dist/`.

## Build, Test, and Development

Use the latest Node.js LTS and the pnpm version pinned in `package.json`. Run commands from the repository root.

- `pnpm install --frozen-lockfile` installs the locked dependencies.
- `pnpm build` bundles JavaScript and declarations with tsdown. `pnpm dev` rebuilds on changes.
- `pnpm test` runs Vitest once. Use `pnpm test tests/decode.test.ts` to run one suite.
- `pnpm format:check`, `pnpm lint`, and `pnpm typecheck` check formatting, lint rules, and TypeScript types, respectively. Run type-check commands directly and preserve their output and exit status.
- `pnpm bench` runs the configured benchmarks. See [benchmark setup](benchmarks/README.md) for inputs and FFmpeg requirements.

## Coding Style and Naming

Use strict TypeScript, two-space indentation, single quotes, trailing commas, and semicolon-free statements. Use camelCase for functions and their files (`encodeGif.ts`), PascalCase for types and classes (`GifEncoder.ts`), and uppercase snake case for constants (`GIF_WORD_MAX`). Add top-level JSDoc in the `types`, `constants`, and `utils` directories. `pnpm format` applies Oxfmt, and `pnpm lint --fix` applies Oxlint fixes.

## Testing Guidelines

Add regression cases to the relevant `tests/**/*.test.ts` suite and describe the behavior in each test name. Check decoded pixels, timing, or frame metadata when changing GIF output. CI builds and tests across Linux, macOS, and Windows and runs a separate FFmpeg compatibility check. CI sets no numeric coverage threshold.

## Commits and Pull Requests

Follow the `type: summary` format used by `chore: init commit`. Describe the behavior change and verification in the PR, link related issues when available, and attach sample GIFs when output changes visually.
