import * as ToastPrimitive from '@radix-ui/react-toast'
import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'

export interface ToastMessage {
  title: string
  description?: string
  variant?: 'default' | 'success' | 'error'
}

interface ToastItem extends ToastMessage {
  id: number
}

type ToastFunction = (message: ToastMessage) => void

const ToastContext = createContext<ToastFunction | null>(null)
let nextToastId = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const addToast = useCallback<ToastFunction>((message) => {
    nextToastId += 1
    setItems((current) => [...current, { ...message, id: nextToastId }])
  }, [])
  const removeToast = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])
  const { t } = useTranslation()

  return (
    <ToastContext.Provider value={addToast}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}
        {items.map((item) => (
          <ToastPrimitive.Root
            key={item.id}
            className={cn(
              'grid gap-1 rounded-card border border-line bg-surface p-4 text-ink shadow-soft',
              item.variant === 'success' && 'border-ok',
              item.variant === 'error' && 'border-bad',
            )}
            onOpenChange={(open) => {
              if (!open) {
                removeToast(item.id)
              }
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <ToastPrimitive.Title className="text-sm font-semibold">{item.title}</ToastPrimitive.Title>
                {item.description ? (
                  <ToastPrimitive.Description className="mt-1 text-sm text-muted">
                    {item.description}
                  </ToastPrimitive.Description>
                ) : null}
              </div>
              <ToastPrimitive.Close
                aria-label={t('common.dismiss')}
                className="grid size-11 shrink-0 place-items-center rounded-card hover:bg-blush"
              >
                <X aria-hidden="true" className="size-4" />
              </ToastPrimitive.Close>
            </div>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed [inset-inline:1rem] [inset-block-end:1rem] z-[100] flex max-h-[80vh] flex-col gap-2 sm:[inset-inline-start:auto] sm:w-96" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastFunction {
  const toast = useContext(ToastContext)
  if (!toast) {
    throw new Error('useToast must be used within ToastProvider.')
  }
  return toast
}
