import { useEffect, useState } from 'react'
import { ApiError } from '../api/client'

export function useRateLimitSeconds(error: unknown): number {
  const retryAfter = error instanceof ApiError && error.status === 429 ? error.retryAfterSeconds ?? 0 : 0
  const [remaining, setRemaining] = useState(retryAfter)

  useEffect(() => {
    setRemaining(retryAfter)
  }, [error, retryAfter])

  useEffect(() => {
    if (remaining <= 0) {
      return
    }
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [remaining])

  return remaining
}
