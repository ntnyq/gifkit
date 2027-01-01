import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Toggle } from './Toggle.vue'

export const toggleVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-md text-xs/normal font-medium outline-none transition whitespace-nowrap',
    'icon:pointer-events-none unsized-icon:size-4 icon:shrink-0',
    'hover:bg-gray-200 dark:hover:bg-gray-600 hover:text-gray-600 dark:hover:text-gray-300',
    'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
    'aria-invalid:ring-red-600/20 dark:aria-invalid:ring-red-400/40 aria-invalid:border-red-700 dark:aria-invalid:border-red-400',
    'disabled:pointer-events-none disabled:opacity-50',
    'state-on:bg-indigo-50 dark:state-on:bg-indigo-500/20 state-on:text-indigo-600 dark:state-on:text-indigo-300',
  ],
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline:
          'border border-gray-300 dark:border-gray-500 bg-transparent shadow-xs hover:bg-indigo-50 dark:hover:bg-indigo-500/20 hover:text-indigo-600 dark:hover:text-indigo-300',
      },
      size: {
        default: 'h-8 px-1.75 min-w-8',
        sm: 'h-7 px-1.5 min-w-7',
        lg: 'h-10 px-2.5 min-w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export type ToggleVariants = VariantProps<typeof toggleVariants>
