import type { AnyRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { setUnauthorizedHandler } from '../../../lib/api'
import type { AuthContextValue } from './use-auth'

export function useSessionExpiry(auth: AuthContextValue, router: AnyRouter) {
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (auth.status !== 'authenticated') {
        return
      }

      const { pathname, search, hash } = window.location

      if (pathname === '/signin' || pathname === '/signup') {
        return
      }

      const currentTarget = `${pathname}${search}${hash}`
      auth.expire()

      void router
        .navigate({
          to: '/signin',
          search: { redirect: currentTarget, notice: 'expired' },
          replace: true,
        })
        .then(() => router.invalidate())
        .catch(() => {
          window.location.assign(
            `/signin?redirect=${encodeURIComponent(currentTarget)}&notice=expired`,
          )
        })
    })

    return () => setUnauthorizedHandler(null)
  }, [auth, router])
}
