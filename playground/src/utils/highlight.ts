import { createHighlighterCoreSync } from '@shikijs/core'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import typescript from '@shikijs/langs/typescript'
import githubDark from '@shikijs/themes/github-dark'
import githubLight from '@shikijs/themes/github-light'

/**
 * Reuse the TypeScript grammar across code dialogs.
 */
const highlighter = createHighlighterCoreSync({
  engine: createJavaScriptRegexEngine(),
  langs: [typescript],
  themes: [githubLight, githubDark],
})

/**
 * Render the example for both playground themes.
 *
 * @param code - TypeScript example
 * @returns Highlighted HTML
 */
export function highlight(code: string) {
  return highlighter.codeToHtml(code, {
    lang: 'typescript',
    themes: { light: 'github-light', dark: 'github-dark' },
  })
}
