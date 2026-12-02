import type { AnyRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { setUnauthorizedHandler } from '../../../lib/api'
import { shouldInvalidateRouter } from '../state'
import type { AuthContextValue } from './use-auth'

export function useAuthRouterSync(auth: AuthContextValue, router: AnyRouter) {
  const { status, expire } = auth
  const previousStatus = useRef(status)

  useEffect(() => {
    setUnauthorizedHandler(expire)

    return () => setUnauthorizedHandler(null)
  }, [expire])

  useEffect(() => {
    const from = previousStatus.current
    previousStatus.current = status

    if (shouldInvalidateRouter(from, status)) {
      void router.invalidate()
    }
  }, [router, status])
}
