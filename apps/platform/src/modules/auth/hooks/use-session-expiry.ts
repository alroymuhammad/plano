import type { AnyRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { setUnauthorizedHandler } from '../../../lib/api'
import type { AuthContextValue } from './use-auth'

export function useSessionExpiry(auth: AuthContextValue, router: AnyRouter) {
  const expiring = useRef(false)

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (expiring.current || !auth.isAuthenticated) {
        return
      }

      const { pathname, search, hash } = window.location

      if (pathname === '/signin' || pathname === '/signup') {
        return
      }

      expiring.current = true
      const currentTarget = `${pathname}${search}${hash}`

      void auth
        .clearSession()
        .then(async () => {
          await router.navigate({
            to: '/signin',
            search: { redirect: currentTarget, notice: 'expired' },
            replace: true,
          })
          await router.invalidate()
        })
        .catch(() => {
          window.location.assign(
            `/signin?redirect=${encodeURIComponent(currentTarget)}&notice=expired`,
          )
        })
        .finally(() => {
          expiring.current = false
        })
    })

    return () => setUnauthorizedHandler(null)
  }, [auth, router])
}
