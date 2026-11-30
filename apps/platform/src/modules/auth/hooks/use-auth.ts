import { createContext, useContext } from 'react'
import type { AuthSession } from '../client'

export type AuthResult = {
  error?: string
}

export type AuthContextValue = {
  isAuthenticated: boolean
  isLoading: boolean
  user: AuthSession['user'] | null
  session: AuthSession['session'] | null
  signIn: (input: { email: string; password: string }) => Promise<AuthResult>
  signUp: (input: { name: string; email: string; password: string }) => Promise<AuthResult>
  signOut: () => Promise<AuthResult>
  clearSession: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext)

  if (!auth) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return auth
}
