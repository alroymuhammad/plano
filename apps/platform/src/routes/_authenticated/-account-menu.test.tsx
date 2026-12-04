import '../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import { AccountMenu } from './-account-menu'

describe('AccountMenu', () => {
  afterEach(cleanup)

  it('renders the email when present', () => {
    render(
      <AccountMenu
        email="analyst@plano.id"
        name="Rina Wijaya"
        signingOut={false}
        onSignOut={mock.fn()}
      />,
    )

    assert.ok(screen.getByRole('button', { name: /analyst@plano\.id/ }))
  })

  it('falls back to the display name when email is empty', () => {
    render(<AccountMenu email="   " name="Rina Wijaya" signingOut={false} onSignOut={mock.fn()} />)

    const trigger = screen.getByRole('button', { name: /Rina Wijaya/ })

    assert.ok(trigger)
    assert.ok(trigger.textContent?.includes('R'))
  })

  it('falls back to Account when both email and display name are empty', () => {
    render(<AccountMenu email="" name="" signingOut={false} onSignOut={mock.fn()} />)

    const trigger = screen.getByRole('button', { name: /Account/ })

    assert.ok(trigger)
    assert.ok(trigger.textContent?.includes('A'))
  })
})
