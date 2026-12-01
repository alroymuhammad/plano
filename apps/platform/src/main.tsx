import { Spinner } from '@plano/ui/components/spinner'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AuthProvider } from './modules/auth/components/auth-provider'
import { useAuth } from './modules/auth/hooks/use-auth'
import { useSessionExpiry } from './modules/auth/hooks/use-session-expiry'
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
  const [sessionResolved, setSessionResolved] = useState(false)

  if (!sessionResolved && !auth.isLoading) {
    setSessionResolved(true)
  }

  useSessionExpiry(auth, router)

  if (!sessionResolved) {
    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#EFF4F8] text-[#1B3B5C]">
        <Spinner className="size-5" />
      </div>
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
