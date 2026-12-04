import { Alert, AlertDescription } from '@plano/ui/components/alert'
import { Button } from '@plano/ui/components/button'
import { Field, FieldGroup, FieldLabel } from '@plano/ui/components/field'
import { Input } from '@plano/ui/components/input'
import { Link } from '@tanstack/react-router'
import { PasswordInput } from './auth-layout'

export type SignUpContentProps = {
  signUpEnabled: boolean
  loading?: boolean
  pending: boolean
  error?: string
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

export function SignUpContent({
  signUpEnabled,
  loading = false,
  pending,
  error,
  onSubmit,
}: SignUpContentProps) {
  if (loading) {
    return null
  }

  if (!signUpEnabled) {
    return (
      <div className="space-y-4">
        <Alert className="border-[#CFDBE7] bg-[#F5F8FB] py-3 text-[#1E3145]">
          <AlertDescription className="text-[#1E3145]">
            Plano is currently invite-only. Public registration is disabled; please sign in with
            your provisioned analyst account.
          </AlertDescription>
        </Alert>

        <Button asChild className="h-10 w-full bg-[#1B3B5C] text-white hover:bg-[#142D47]">
          <Link to="/signin" search>
            Go to sign in
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup className="gap-4">
        <Field className="gap-1.5">
          <FieldLabel htmlFor="name" className="text-[#1E3145]">
            Full name
          </FieldLabel>
          <Input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="e.g. Nadia Kusuma"
            required
            className="h-10 border-[#CBD6E2] bg-white px-3.5 text-sm text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:border-[#1B3B5C] focus-visible:ring-[#1B3B5C]/15"
          />
        </Field>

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
            autoComplete="new-password"
            placeholder="Enter your password"
            minLength={8}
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
          {pending ? 'Creating account…' : 'Create account'}
        </Button>
      </FieldGroup>
    </form>
  )
}
