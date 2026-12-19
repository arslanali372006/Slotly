import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { ApiError } from './api/client'
import { AppErrorBoundary } from './components/feedback/AppErrorBoundary'
import { ErrorState } from './components/ui/ErrorState'
import { Skeleton } from './components/ui/Skeleton'
import { ToastProvider, useToast } from './components/ui/Toast'
import { TooltipProvider } from './components/ui/Tooltip'
import { router } from './routes'
import { useSessionStore } from './features/auth/session'
import { useTranslation } from 'react-i18next'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) =>
        error instanceof ApiError
          ? (error.status === 0 || error.status >= 500) && failureCount < 2
          : failureCount < 2,
    },
  },
})

function SessionExpiryNotice() {
  const { t } = useTranslation()
  const toast = useToast()

  useEffect(() => {
    if (window.sessionStorage.getItem('session_expired') === 'true') {
      window.sessionStorage.removeItem('session_expired')
      toast({ title: t('auth.sessionExpired'), variant: 'error' })
    }
  }, [t, toast])

  return null
}

function SessionBootstrap() {
  const { t } = useTranslation()
  const ready = useSessionStore((state) => state.ready)
  const error = useSessionStore((state) => state.error)
  const restore = useSessionStore((state) => state.restore)

  useEffect(() => {
    if (!ready) {
      void restore().catch(() => undefined)
    }
  }, [ready, restore])

  if (error) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <ErrorState
          message={error}
          onRetry={() => {
            void restore().catch(() => undefined)
          }}
          title={t('auth.restoreError')}
        />
      </main>
    )
  }

  if (!ready) {
    return (
      <main className="mx-auto grid min-h-screen max-w-3xl content-center gap-4 p-6" aria-busy="true">
        <Skeleton className="h-8 w-2/5" />
        <Skeleton className="h-40 w-full" />
      </main>
    )
  }

  return (
    <>
      <SessionExpiryNotice />
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </>
  )
}

export default function App() {
  const { t } = useTranslation()
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ToastProvider>
          <AppErrorBoundary
            fallback={
              <main className="mx-auto max-w-3xl p-6">
                <ErrorState
                  message={t('errors.page')}
                  onRetry={() => window.location.reload()}
                />
              </main>
            }
          >
            <SessionBootstrap />
          </AppErrorBoundary>
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}
