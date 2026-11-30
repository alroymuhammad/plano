import { Button } from '@plano/ui/components/button'
import { ErrorState } from '@plano/ui/components/error-state'
import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { useState } from 'react'
import { useAuth } from '../modules/auth/hooks/use-auth'
import { useSignOut } from '../modules/auth/hooks/use-sign-out'
import { useWorkspaceHeader } from '../modules/documents/hooks/use-workspace-header'

function formatTechnicalDetails(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? `${error.name}: ${error.message}`
  }

  if (typeof error === 'string') {
    return error
  }

  try {
    return JSON.stringify(error, null, 2)
  } catch {
    return String(error)
  }
}

export function RouteErrorView({
  error,
  reset,
  title = 'Something went wrong',
  description,
  variant = 'workspace',
}: {
  error: unknown
  reset?: () => void
  title?: string
  description?: string
  variant?: 'workspace' | 'fullscreen'
}) {
  const auth = useAuth()
  const router = useRouter()
  const signOut = useSignOut()
  const [retrying, setRetrying] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  async function handleRetry() {
    setRetrying(true)

    try {
      reset?.()
      await router.invalidate()
    } finally {
      setRetrying(false)
    }
  }

  async function handleSignOut() {
    setSigningOut(true)

    try {
      await signOut()
    } finally {
      setSigningOut(false)
    }
  }

  const resolvedDescription =
    description ??
    (auth.isAuthenticated
      ? 'We couldn’t load this view right now. You can retry, open a blank document, or sign out.'
      : 'We couldn’t load this view right now. Try again in a moment.')

  return (
    <ErrorState
      title={title}
      description={resolvedDescription}
      variant={variant}
      technicalDetails={import.meta.env.DEV ? formatTechnicalDetails(error) : null}
      actions={
        <>
          <Button
            type="button"
            disabled={retrying || signingOut}
            onClick={handleRetry}
            className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
          >
            {retrying ? 'Retrying…' : 'Retry'}
          </Button>

          {auth.isAuthenticated && (
            <Button
              asChild
              variant="outline"
              className="border-[#CBD6E2] bg-white text-[#1B3B5C] shadow-none hover:bg-[#EFF4F8] hover:text-[#142D47]"
            >
              <Link to="/document">Open blank document</Link>
            </Button>
          )}

          {auth.isAuthenticated && (
            <Button
              type="button"
              variant="ghost"
              disabled={retrying || signingOut}
              onClick={handleSignOut}
              className="text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </Button>
          )}
        </>
      }
    />
  )
}

export function createWorkspaceErrorComponent({
  headerTitle,
  title,
  description,
}: {
  headerTitle: string
  title: string
  description: string
}) {
  return function WorkspaceError({ error, reset }: ErrorComponentProps) {
    useWorkspaceHeader(headerTitle, 'idle')

    return <RouteErrorView error={error} reset={reset} title={title} description={description} />
  }
}
