import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { AuthLayout } from './auth-layout'
import { SignUpContent } from './sign-up-content'

function renderWithRouter(ui: React.ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  return render(<RouterContextProvider router={router}>{ui}</RouterContextProvider>)
}

describe('AuthLayout invite-only behavior', () => {
  afterEach(cleanup)

  it('hides the signup link on signin when signUpEnabled is false', () => {
    renderWithRouter(
      <AuthLayout
        mode="signin"
        signUpEnabled={false}
        badge="Analyst access"
        title="Sign in to Plano"
        description="Enter your email and password to access your cases."
      >
        <div>Sign in form</div>
      </AuthLayout>,
    )

    assert.equal(screen.queryByRole('link', { name: /sign up/i }), null)
    assert.equal(screen.queryByText(/Need an account/i), null)
  })

  it('shows the signup link on signin when signUpEnabled is true', () => {
    renderWithRouter(
      <AuthLayout
        mode="signin"
        signUpEnabled={true}
        badge="Analyst access"
        title="Sign in to Plano"
        description="Enter your email and password to access your cases."
      >
        <div>Sign in form</div>
      </AuthLayout>,
    )

    const link = screen.getByRole('link', { name: /sign up/i })
    assert.equal(link.getAttribute('href'), '/signup')
  })
})

describe('SignUpContent invite-only behavior', () => {
  afterEach(cleanup)

  it('blocks registration and links to /signin when signUpEnabled is false', () => {
    renderWithRouter(<SignUpContent signUpEnabled={false} pending={false} onSubmit={mock.fn()} />)

    assert.equal(screen.queryByLabelText(/full name/i), null)
    assert.equal(screen.queryByRole('button', { name: /create account/i }), null)
    assert.match(screen.getByText(/invite-only/i).textContent ?? '', /invite-only/i)

    const signInLink = screen.getByRole('link', { name: /sign in/i })
    assert.equal(signInLink.getAttribute('href'), '/signin')
  })

  it('renders the registration form when signUpEnabled is true', () => {
    renderWithRouter(<SignUpContent signUpEnabled={true} pending={false} onSubmit={mock.fn()} />)

    assert.ok(screen.getByLabelText(/full name/i))
    assert.ok(screen.getByLabelText(/email address/i))
    assert.ok(screen.getByLabelText(/^password$/i))
    assert.ok(screen.getByRole('button', { name: /create account/i }))
  })
})
