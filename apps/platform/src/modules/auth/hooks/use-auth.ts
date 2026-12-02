import { createContext, useContext } from 'react'
import type { AuthSession } from '../client'
import type { AuthState, AuthStatus } from '../state'

export type AuthResult = {
  error?: string
}

export type AuthContextValue = {
  state: AuthState
  status: AuthStatus
  isAuthenticated: boolean
  user: AuthSession['user'] | null
  userId: string | null
  expiredUserId: string | null
  session: AuthSession['session'] | null
  signIn: (input: { email: string; password: string }) => Promise<AuthResult>
  signUp: (input: { name: string; email: string; password: string }) => Promise<AuthResult>
  signOut: () => Promise<AuthResult>
  expire: () => void
  retry: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext)

  if (!auth) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return auth
}
