# Frontend (`apps/platform`)

React 19 + Vite + TanStack Router (file-based) + Tailwind v4. Module-driven.

## Structure

```
apps/platform/src/
  main.tsx
  index.css
  routes/                  pages and routes (file-based). Pages live here, not in modules.
  modules/{module-name}/
    components/            reusable components only
    hooks/                 reusable hooks only
    types.ts
```

## Rules

- Pages/routes are written in `src/routes/`. Never put a page in a module.
- `components/` and `hooks/` hold only things reused (or clearly about to be reused). Single-use pieces stay in the route file.
- `routeTree.gen.ts` is generated. Don't edit or commit it.
- Style with Tailwind classes. No CSS files beyond `index.css`.
- Call the API through `apiJson` from `src/lib/api.ts` with `/api/*` paths (Vite proxies to the API in dev). Streams use `apiFetch` from the same file. Failed calls throw `ApiRequestError`, and expired sessions are detected with `isUnauthorizedError`. Module clients don't define their own error classes.
- Auth goes through `authClient` from `src/modules/auth/client.ts` (decision 0006).
- Route protection uses TanStack Router pathless layouts (`src/routes/_authenticated/` and `src/routes/_auth/`) backed by a reactive `AuthProvider` passed into `<RouterProvider context={{ auth }} />`, with `router.invalidate()` on auth changes (decision 0032).
- Auth state is `auth.status` (`unknown`, `unreachable`, `authenticated`, `anonymous`, `expired`), one reducer in `modules/auth/state.ts`. Routes read `auth.isAuthenticated`. Don't render the router while the status is `unknown` or `unreachable`. Report a 401 with `auth.expire()` and Retry with `auth.retry()` (decision 0048).
- Background session results feed the same reducer: `AuthProvider` reads `authClient.useSession()` (focus refetch and better-auth's sign-out broadcast), and a sign-in in one tab sends a `plano.auth.signed-in` message so other tabs refetch. `useSessionExpiry` calls `router.invalidate()` when the status enters `authenticated` or `expired`, so the guards decide the redirect. Expiry does not call `navigate` itself: the `_authenticated` guard adds `notice=expired`. Sign-out is the exception: `useSignOut` navigates and invalidates itself, because it may show the `signout-error` notice. Before it runs, the layout calls the open draft's `flush()` through the active document context and confirms if it resolves `false` (decision 0051). Sign-in forms don't invalidate; the status change does.
- Shared UI primitives come from `@plano/ui/components/*` instead of raw HTML form controls.
- Server state lives in hooks inside the module; keep components dumb.
- Cross-module reuse of generic UI goes to `packages/ui`, not module-to-module imports.
- Flows with several phases (save, create, handoff) are one reducer over a discriminated union with legal transitions only, not parallel refs or booleans. No module-level mutable state for user data or handoffs between routes; share state through a layout route or router state (decision 0043).
- Pure logic (reducers, parsers, rules) gets a `*.test.ts` next to it, run by `pnpm --filter platform test` on `node:test` through `tsx` (decision 0052). Don't test React components this way.
- The workspace layout owns the Analysis Document list fetch. Route loaders don't call `listDocuments`. AI Chat (anvia, `@plano/ui/chat`) loads lazily from the layout, so the layout and other routes don't import it statically (decision 0049).
