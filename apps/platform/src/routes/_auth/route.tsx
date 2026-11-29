import { Outlet, createFileRoute, redirect } from '@tanstack/react-router'

function safeRedirectTarget(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/')) {
    return undefined
  }

  const target = new URL(value, window.location.origin)

  if (target.origin !== window.location.origin) {
    return undefined
  }

  return `${target.pathname}${target.search}${target.hash}`
}

export const Route = createFileRoute('/_auth')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: safeRedirectTarget(search.redirect),
  }),
  beforeLoad: ({ context, search }) => {
    if (!context.auth.isAuthenticated) {
      return
    }

    if (search.redirect) {
      throw redirect({ href: search.redirect, replace: true })
    }

    throw redirect({ to: '/document', replace: true })
  },
  component: () => <Outlet />,
})
