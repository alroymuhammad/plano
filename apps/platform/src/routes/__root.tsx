import { Outlet, createRootRouteWithContext } from '@tanstack/react-router'
import type { AuthContextValue } from '../modules/auth/hooks/use-auth'
import { RouteErrorView } from './-error-view'

export type RouterContext = {
  auth: AuthContextValue
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => <Outlet />,
  errorComponent: (props) => <RouteErrorView {...props} variant="fullscreen" />,
})
