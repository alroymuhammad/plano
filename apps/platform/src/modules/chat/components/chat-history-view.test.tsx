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

function controller(title = thread.title): ChatThreadsController {
  return {
    threads: [{ ...thread, title }],
    loading: false,
    error: null,
    refresh: async () => {},
    rename: async () => {},
  } as unknown as ChatThreadsController
}

function renderHistory(title = thread.title) {
  return render(
    <ChatHistoryView
      threadsController={controller(title)}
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

  it('clamps long unbreakable thread titles to two lines with top-aligned actions', () => {
    const longTitle =
      'Analisis_Ketentuan_KDB_KLB_RDTR_Surabaya_2024_UnbreakableThreadTitleWithoutSpaces_0123456789012345678901234567890123456789'

    renderHistory(longTitle)

    const selectButton = screen.getByRole('button', { name: new RegExp(`^${longTitle}`) })
    const actions = screen.getByRole('button', { name: `Actions for ${longTitle}` })
    const titleSpan = screen.getByText(longTitle)
    const scrollArea = selectButton.closest('[data-slot="scroll-area"]')

    assert.ok(scrollArea?.className.includes('[&_[data-slot=scroll-area-viewport]>div]:block!'))

    const buttonClasses = selectButton.className.split(/\s+/)
    assert.ok(buttonClasses.includes('whitespace-normal'))
    assert.ok(buttonClasses.includes('min-w-0'))
    assert.ok(buttonClasses.includes('shrink'))

    const titleClasses = titleSpan.className.split(/\s+/)
    assert.ok(titleClasses.includes('line-clamp-2'))
    assert.ok(titleClasses.includes('wrap-anywhere'))
    assert.ok(!titleClasses.includes('truncate'))
    assert.equal(titleSpan.getAttribute('title'), longTitle)

    const actionClasses = actions.className.split(/\s+/)
    assert.ok(actionClasses.includes('top-1.5'))
    assert.ok(!actionClasses.includes('top-1/2'))
  })

  it('enforces a 12px typography floor and 2xl wide-screen text scaling', () => {
    const { container } = renderHistory('RTRW Surabaya thread')

    const backButton = screen.getByRole('button', { name: 'Chat History' })
    const titleSpan = screen.getByText('RTRW Surabaya thread')
    const timestampSpan = titleSpan.nextElementSibling

    assert.ok(backButton.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(titleSpan.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(timestampSpan?.className.split(/\s+/).includes('text-xs'))
    assert.ok(timestampSpan?.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
  })
})
