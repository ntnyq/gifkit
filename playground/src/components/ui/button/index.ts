import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2.25 whitespace-nowrap rounded-lg text-sm/tight font-medium transition-colors shrink-0 outline-none',
    'icon:pointer-events-none',
    'focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 focus-visible:ring-3',
    'aria-invalid:ring-red-600/20 dark:aria-invalid:ring-red-400/40 aria-invalid:border-red-700 dark:aria-invalid:border-red-400',
    'disabled:pointer-events-none disabled:opacity-50',
  ],
  {
    variants: {
      variant: {
        default:
          'bg-indigo-600 dark:bg-indigo-500 text-white hover:bg-indigo-700 dark:hover:bg-indigo-600',
        destructive:
          'bg-red-700 text-white hover:bg-red-800 dark:hover:bg-red-700 focus-visible:ring-red-600/20 dark:focus-visible:ring-red-400/40 dark:bg-red-600',
        outline:
          'border bg-white dark:bg-gray-800 shadow-xs hover:bg-gray-50 dark:hover:bg-gray-700/50 hover:text-indigo-600 dark:hover:text-indigo-300',
        secondary:
          'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-100/80 dark:hover:bg-gray-700/80',
        ghost:
          'hover:bg-indigo-50 dark:hover:bg-indigo-500/20 hover:text-indigo-600 dark:hover:text-indigo-300 state-open:bg-indigo-50 dark:state-open:bg-indigo-500/20 state-open:text-indigo-600 dark:state-open:text-indigo-300',
        link: 'text-indigo-600 dark:text-indigo-300 underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-8 px-2.5 max-xs:px-1.75',
        xs: 'h-6 gap-1 rounded-md px-2 text-xs has-icon:px-1.5 unsized-icon:size-3',
        sm: 'h-7 rounded-md gap-1.5 px-2 text-xs has-icon:px-1.5',
        lg: 'h-9.5 rounded-lg px-3.5 text-sm font-semibold',
        icon: 'size-8',
        'icon-xs': 'size-6 rounded-md unsized-icon:size-3',
        'icon-sm': 'size-7',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)
export type ButtonVariants = VariantProps<typeof buttonVariants>
