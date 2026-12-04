import { useEffect, useState } from 'react'
import { apiJson } from '../../../lib/api'

export type AuthConfig = {
  signUpEnabled: boolean
}

export type AuthConfigState = {
  status: 'loading' | 'ready'
  signUpEnabled: boolean
}

export function useAuthConfig(): AuthConfigState {
  const [state, setState] = useState<AuthConfigState>({
    status: 'loading',
    signUpEnabled: false,
  })

  useEffect(() => {
    let active = true

    apiJson<AuthConfig>('/api/auth/config')
      .then((config) => {
        if (!active) {
          return
        }

        setState({
          status: 'ready',
          signUpEnabled: Boolean(config.signUpEnabled),
        })
      })
      .catch(() => {
        if (!active) {
          return
        }

        setState({
          status: 'ready',
          signUpEnabled: false,
        })
      })

    return () => {
      active = false
    }
  }, [])

  return state
}
