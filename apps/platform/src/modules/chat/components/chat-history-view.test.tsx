import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import type { ChatThreadsController } from '../hooks/use-chat-threads'
import type { ChatThread } from '../types'
import { ChatHistoryView } from './chat-history-view'

const thread: ChatThread = {
  id: 'thread-1',
  title: 'KDB dan KLB di RDTR',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
}

function controller(): ChatThreadsController {
  return {
    threads: [thread],
    loading: false,
    error: null,
    refresh: async () => {},
    rename: async () => {},
  } as unknown as ChatThreadsController
}

function renderHistory() {
  return render(
    <ChatHistoryView
      threadsController={controller()}
      activeThreadId={undefined}
      onBack={() => {}}
      onSelectThread={() => {}}
      onDeleteThread={async () => {}}
    />,
  )
}

describe('ChatHistoryView', () => {
  afterEach(cleanup)

  it('lets the thread list fill the scroll area width', () => {
    renderHistory()

    const row = screen.getByRole('button', { name: /^KDB dan KLB di RDTR/ }).parentElement
    const list = row?.parentElement

    assert.match(list?.className ?? '', /\bw-full\b/)
    assert.doesNotMatch(list?.className ?? '', /\bw-80\b/)
  })

  it('shows the row actions on touch screens, where there is no hover', () => {
    renderHistory()

    const actions = screen.getByRole('button', { name: 'Actions for KDB dan KLB di RDTR' })

    assert.match(actions.className, /group-hover:opacity-100/)
    assert.match(actions.className, /\[@media\(hover:none\)\]:opacity-100/)
  })
})
