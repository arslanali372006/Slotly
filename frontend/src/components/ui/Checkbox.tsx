import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { Check } from 'lucide-react'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn'

export function Checkbox({ className, ...props }: ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'relative grid size-11 shrink-0 place-items-center text-accent after:absolute after:size-5 after:rounded after:border after:border-line after:bg-surface data-[state=checked]:after:border-accent data-[state=checked]:after:bg-accent',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check aria-hidden="true" className="relative z-10 size-4 text-accent-ink" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
