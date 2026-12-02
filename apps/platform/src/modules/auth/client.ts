import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient()

/**
 * Mounting the session atom makes better-auth send get-session on the next tick, before React
 * renders. That request is the boot check, and AuthProvider reads its result (decision 0048).
 */
authClient.$store.atoms.session.listen(() => {})

export type AuthSession = typeof authClient.$Infer.Session
