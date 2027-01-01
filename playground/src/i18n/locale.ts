import type { Locale } from '@/types/studio'

/**
 * Resolve the first supported language and Chinese writing system.
 * @param locales - Language tags in browser preference order
 * @returns Locale identifier with English as fallback
 */
export function resolveLocale(locales: readonly string[]): Locale {
  for (const tag of locales) {
    const [lang, ...parts] = tag.toLowerCase().split('-')

    if (lang === 'zh') {
      if (parts.includes('hans')) {
        return 'zh-CN'
      }

      return parts.some(part => ['hant', 'tw', 'mo', 'hk'].includes(part))
        ? 'zh-TW'
        : 'zh-CN'
    }

    if (lang === 'ja' || lang === 'ko' || lang === 'en') {
      return lang
    }
  }

  return 'en'
}
