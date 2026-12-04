import { Alert, AlertDescription } from '@plano/ui/components/alert'
import { Button } from '@plano/ui/components/button'
import { Field, FieldGroup, FieldLabel } from '@plano/ui/components/field'
import { Input } from '@plano/ui/components/input'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { AuthLayout, PasswordInput } from '../../modules/auth/components/auth-layout'
import { useAuth } from '../../modules/auth/hooks/use-auth'
import { useAuthConfig } from '../../modules/auth/hooks/use-auth-config'
import { AUTH_NOTICES } from '../../modules/auth/notices'

export const Route = createFileRoute('/_auth/signin')({
  component: SignIn,
})

function SignIn() {
  const auth = useAuth()
  const { signUpEnabled } = useAuthConfig()
  const { notice } = Route.useSearch()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(undefined)
    setPending(true)

    try {
      const { error: authError } = await auth.signIn({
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
      mode="signin"
      signUpEnabled={signUpEnabled}
      badge="Analyst access"
      title="Sign in to Plano"
      description="Enter your email and password to access your cases."
    >
      <form onSubmit={onSubmit}>
        <FieldGroup className="gap-4">
          {notice && !error && (
            <Alert className="border-amber-200 bg-amber-50 py-2.5 text-amber-900">
              <AlertDescription className="text-amber-900">{AUTH_NOTICES[notice]}</AlertDescription>
            </Alert>
          )}

          <Field className="gap-1.5">
            <FieldLabel htmlFor="email" className="text-[#1E3145]">
              Email address
            </FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="analyst@institution.ac.id"
              required
              className="h-10 border-[#CBD6E2] bg-white px-3.5 text-sm text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:border-[#1B3B5C] focus-visible:ring-[#1B3B5C]/15"
            />
          </Field>

          <Field className="gap-1.5">
            <FieldLabel htmlFor="password" className="text-[#1E3145]">
              Password
            </FieldLabel>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
            />
          </Field>

          {error && (
            <Alert variant="destructive" className="border-red-200 bg-red-50 py-2.5 text-red-700">
              <AlertDescription className="text-red-700">{error}</AlertDescription>
            </Alert>
          )}

          <Button
            type="submit"
            disabled={pending}
            className="mt-1 h-10 w-full bg-[#1B3B5C] text-white hover:bg-[#142D47]"
          >
            {pending ? 'Signing in…' : 'Sign in'}
          </Button>
        </FieldGroup>
      </form>
    </AuthLayout>
  )
}
