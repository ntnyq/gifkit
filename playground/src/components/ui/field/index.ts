import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export const fieldVariants = cva(
  'group/field flex w-full gap-2.5 is-invalid:text-red-700 dark:is-invalid:text-red-300',
  {
    variants: {
      orientation: {
        vertical: 'field-column',
        horizontal: 'field-row',
        responsive:
          'field-column @md/field-group:field-row @md/field-group:*:w-auto',
      },
    },
    defaultVariants: {
      orientation: 'vertical',
    },
  },
)

export type FieldVariants = VariantProps<typeof fieldVariants>

export { default as Field } from './Field.vue'
export { default as FieldDescription } from './FieldDescription.vue'
export { default as FieldLabel } from './FieldLabel.vue'
