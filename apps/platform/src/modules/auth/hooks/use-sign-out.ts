import { useCallback } from 'react'
import { useAuth } from './use-auth'

export function useSignOut() {
  const auth = useAuth()

  return useCallback(async () => {
    await auth.signOut()
  }, [auth])
}
