import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * Allow standard Tailwind classes to override the playground's named utilities.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: { spacing: ['gutter'] },
    classGroups: {
      'max-h': [
        'max-h-sidebar',
        'max-h-preview',
        'max-h-video',
        'max-h-code',
        'max-h-select',
      ],
    },
  },
})

/**
 * Merge conditional class names and resolve Tailwind conflicts.
 * @param classes - Class values accepted by clsx
 * @returns Combined class attribute
 */
export function cn(...classes: ClassValue[]) {
  return twMerge(clsx(classes))
}
