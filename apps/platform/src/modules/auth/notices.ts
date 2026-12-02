import { SESSION_EXPIRED_MESSAGE } from '../../lib/api'

export const AUTH_NOTICES = {
  expired: SESSION_EXPIRED_MESSAGE,
  'signout-error':
    'Couldn’t reach the server to end your session. Refreshing may sign you back in until the server is reachable.',
} as const

export type AuthNotice = keyof typeof AUTH_NOTICES

export function parseAuthNotice(value: unknown): AuthNotice | undefined {
  if (typeof value === 'string' && Object.hasOwn(AUTH_NOTICES, value)) {
    return value as AuthNotice
  }

  return undefined
}
