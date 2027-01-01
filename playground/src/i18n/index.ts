import { useStorage, usePreferredLanguages } from '@vueuse/core'
import { watchEffect } from 'vue'
import { createI18n } from 'vue-i18n'
import type { Locale } from '@/types/studio'
import en from './en.json'
import ja from './ja.json'
import ko from './ko.json'
import { LOCALES } from './labels'
import { resolveLocale } from './locale'
import zhCN from './zh-CN.json'
import zhTW from './zh-TW.json'

export const localePref = useStorage<Locale | 'auto'>('gifkit-language', 'auto')
const browserLocales = usePreferredLanguages()

export const i18n = createI18n({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: { en, ja, ko, 'zh-CN': zhCN, 'zh-TW': zhTW },
})
watchEffect(() => {
  const selected = localePref.value
  const locale =
    selected === 'auto' || !Object.hasOwn(LOCALES, selected)
      ? resolveLocale(browserLocales.value)
      : selected

  i18n.global.locale.value = locale
  document.documentElement.lang = locale
})
