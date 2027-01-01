import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Alert } from './Alert.vue'
export { default as AlertDescription } from './AlertDescription.vue'

export const alertVariants = cva(
  'relative flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-sm child-icon:size-4 child-icon:translate-y-0.5',
  {
    variants: {
      variant: {
        default: 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100',
        destructive:
          'text-red-700 dark:text-red-300 bg-white dark:bg-gray-800 alert-description:text-red-700/90 dark:alert-description:text-red-300/90',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export type AlertVariants = VariantProps<typeof alertVariants>
