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

  it('enforces a 12px typography floor and 2xl wide-screen text scaling', () => {
    const { container } = render(
      <AccountMenu
        email="analyst@plano.id"
        name="Rina Wijaya"
        signingOut={false}
        onSignOut={mock.fn()}
      />,
    )

    const label = screen.getByText('analyst@plano.id')

    assert.ok(label.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
  })
})
