# 0032 — Reactive auth context with TanStack Router guards

Status: accepted (amended by 0048)
Date: 2026-11-29

## Context

Decision [0031](0031-tanstack-router-auth-guards.md) passed a static `getSession` function in router context so every guarded navigation called `authClient.getSession()` over the network and auth transitions navigated imperatively without invalidating router state. TanStack Router's official [Authenticated Routes guide](https://tanstack.com/router/latest/docs/guide/authenticated-routes) recommends feeding reactive auth state into `<RouterProvider router={router} context={{ auth }} />` from an `AuthProvider`, reading `context.auth.isAuthenticated` in `beforeLoad`, and calling `router.invalidate()` on auth state changes.

## Decision

Supersede [0031](0031-tanstack-router-auth-guards.md) with TanStack Router's reactive auth context pattern backed by better-auth (decision [0006](0006-better-auth.md)):

- `apps/platform/src/modules/auth/` exposes an `AuthProvider` and `useAuth()` hook powered by `authClient.useSession()` alongside `signIn`, `signUp`, and `signOut` actions, providing `{ isAuthenticated, isLoading, user, session, ... }`.
- `apps/platform/src/routes/__root.tsx` types `RouterContext` around `{ auth: AuthContextValue }` via `createRootRouteWithContext<RouterContext>()`.
- `apps/platform/src/main.tsx` initializes the router with `context: { auth: undefined! }`, wraps the app in `<AuthProvider>`, waits while `auth.isLoading` is true on initial boot (preventing false redirects), and passes live `context={{ auth }}` into `<RouterProvider>`.
- Pathless layouts `src/routes/_authenticated/route.tsx` and `src/routes/_auth/route.tsx` check `context.auth.isAuthenticated` synchronously in `beforeLoad` (redirecting unauthenticated visitors to `/signin?redirect=...` and authenticated visitors away from `/signin` & `/signup` to `/document`).
- Sign-in, sign-up, and sign-out flows call `await router.invalidate()` after updating session state so active route guards and loaders re-evaluate cleanly.

## Consequences

- Guarded route transitions no longer issue redundant `/api/auth/get-session` requests on every navigation.
- Auth state stays synchronized between React UI components and TanStack Router's `beforeLoad` guards.
- Client-side guards remain UI navigation protection only; every protected `apps/api` endpoint still validates the better-auth session independently on the server.
