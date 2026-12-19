import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ComponentPropsWithoutRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export function DialogContent({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  const { t } = useTranslation()

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40 transition-opacity duration-quick" />
      <DialogPrimitive.Content
        className={cn(
          'fixed [inset-inline:0] [inset-block-end:0] z-50 max-h-[90dvh] overflow-y-auto rounded-t-sheet border border-line bg-surface p-6 shadow-soft outline-none sm:[inset-block-start:50%] sm:[inset-inline-start:50%] sm:[inset-block-end:auto] sm:w-[min(100%-2rem,32rem)] sm:[transform:translate(-50%,-50%)] sm:rounded-sheet',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="absolute end-4 top-4 grid size-11 place-items-center rounded-card text-muted hover:bg-blush hover:text-ink"
          aria-label={t('common.close')}
        >
          <X aria-hidden="true" className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogTitle({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('font-heading text-2xl font-semibold text-ink', className)}
      {...props}
    />
  )
}

export function DialogDescription({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('mt-2 text-sm text-muted', className)} {...props} />
}

export const Sheet = Dialog
export const SheetTrigger = DialogTrigger
export const SheetClose = DialogClose

export function SheetContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogContent>) {
  return <DialogContent className={className} {...props} />
}
