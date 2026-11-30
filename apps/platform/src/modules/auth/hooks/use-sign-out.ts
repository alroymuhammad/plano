import { useNavigate, useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { useAuth } from './use-auth'

export function useSignOut() {
  const auth = useAuth()
  const router = useRouter()
  const navigate = useNavigate()

  return useCallback(async () => {
    const result = await auth.signOut()

    await navigate({
      to: '/signin',
      search: result.error ? { notice: 'signout-error' } : {},
      replace: true,
    })
    await router.invalidate()
  }, [auth, navigate, router])
}
