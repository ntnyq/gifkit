import { createContext } from 'reka-ui'
import type { Studio } from '@/composables/useStudio'
import type { Controls } from '@/types/studio'

export interface SettingsContext {
  studio: Studio
  controls: Controls
}

export const [useSettings, provideSettings] =
  createContext<SettingsContext>('Settings')
