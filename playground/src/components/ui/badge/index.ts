import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Badge } from './Badge.vue'

export const badgeVariants = cva(
  [
    'inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs/3.5 font-medium w-fit whitespace-nowrap shrink-0 gap-1 transition overflow-hidden',
    'child-icon:size-3 child-icon:pointer-events-none',
    'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
    'aria-invalid:ring-red-600/20 dark:aria-invalid:ring-red-400/40 aria-invalid:border-red-700 dark:aria-invalid:border-red-400',
  ],
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-indigo-600 dark:bg-indigo-500 text-white as-link:hover:bg-indigo-700 dark:as-link:hover:bg-indigo-600',
        secondary:
          'border-transparent bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 as-link:hover:bg-gray-100/90 dark:as-link:hover:bg-gray-700/90',
        destructive:
          'border-transparent bg-red-700 text-white as-link:hover:bg-red-800 dark:as-link:hover:bg-red-700 focus-visible:ring-red-600/20 dark:focus-visible:ring-red-400/40 dark:bg-red-600',
        outline:
          'text-gray-800 dark:text-gray-100 as-link:hover:bg-indigo-50 dark:as-link:hover:bg-indigo-500/20 as-link:hover:text-indigo-600 dark:as-link:hover:text-indigo-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)
export type BadgeVariants = VariantProps<typeof badgeVariants>
