import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { AuthLayout } from '../../modules/auth/components/auth-layout'
import { SignUpContent } from '../../modules/auth/components/sign-up-content'
import { useAuth } from '../../modules/auth/hooks/use-auth'
import { useAuthConfig } from '../../modules/auth/hooks/use-auth-config'

export const Route = createFileRoute('/_auth/signup')({
  component: SignUp,
})

function SignUp() {
  const auth = useAuth()
  const { status, signUpEnabled } = useAuthConfig()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(undefined)
    setPending(true)

    try {
      const { error: authError } = await auth.signUp({
        name: String(form.get('name') ?? ''),
        email: String(form.get('email') ?? ''),
        password: String(form.get('password') ?? ''),
      })

      if (authError) {
        setError(authError)
        return
      }
    } catch {
      setError('Couldn’t reach Plano. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthLayout
      mode="signup"
      signUpEnabled={signUpEnabled}
      badge={signUpEnabled ? 'New analyst registration' : 'Invite-only access'}
      title={signUpEnabled ? 'Create an account' : 'Registration disabled'}
      description={
        signUpEnabled
          ? 'Enter your details to open your planning research workspace.'
          : 'New accounts are provisioned by an administrator.'
      }
    >
      <SignUpContent
        signUpEnabled={signUpEnabled}
        loading={status === 'loading'}
        pending={pending}
        error={error}
        onSubmit={onSubmit}
      />
    </AuthLayout>
  )
}
