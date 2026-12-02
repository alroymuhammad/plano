import { Button } from '@plano/ui/components/button'
import { ErrorState } from '@plano/ui/components/error-state'
import { Spinner } from '@plano/ui/components/spinner'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AuthProvider } from './modules/auth/components/auth-provider'
import { useAuth } from './modules/auth/hooks/use-auth'
import { useAuthRouterSync } from './modules/auth/hooks/use-auth-router-sync'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  context: {
    auth: undefined!,
  },
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function App() {
  const auth = useAuth()

  useAuthRouterSync(auth, router)

  if (auth.status === 'unknown') {
    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#EFF4F8] text-[#1B3B5C]">
        <Spinner className="size-5" />
      </div>
    )
  }

  if (auth.status === 'unreachable') {
    return (
      <ErrorState
        variant="fullscreen"
        title="Can’t reach Plano"
        description="We couldn’t check your session. Check your connection, then try again."
        actions={
          <Button
            type="button"
            onClick={auth.retry}
            className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
          >
            Retry
          </Button>
        }
      />
    )
  }

  return <RouterProvider router={router} context={{ auth }} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
