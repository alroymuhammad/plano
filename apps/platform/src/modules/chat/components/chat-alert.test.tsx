import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChatAlert } from './chat-alert'

describe('ChatAlert', () => {
  afterEach(cleanup)

  it('shows the message and calls onRetry when Retry is clicked', () => {
    const onRetry = mock.fn()
    render(<ChatAlert error={new Error('boom')} message="Could not load chats" onRetry={onRetry} />)

    assert.match(screen.getByRole('alert').textContent ?? '', /Could not load chats/)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    assert.equal(onRetry.mock.callCount(), 1)
  })
})
