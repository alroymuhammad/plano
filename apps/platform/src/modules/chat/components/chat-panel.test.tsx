import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import { ChatSourcesCard } from './chat-sources-card'
import { LibraryMentionMenu } from './library-mention-menu'
import { ChatPanel } from './chat-panel'
import type { ChatSession } from '../hooks/use-chat-session'
import type { ChatThreadsController } from '../hooks/use-chat-threads'

function threadsFixture(): ChatThreadsController {
  return {
    threads: [],
    loading: false,
    error: null,
    refresh: mock.fn(async () => {}),
    upsert: mock.fn(),
    rename: mock.fn(async () => {}),
    remove: mock.fn(async () => {}),
  } as unknown as ChatThreadsController
}

function sessionFixture(): ChatSession {
  const messages = [
    {
      id: 'msg-user-1',
      role: 'user',
      parts: [{ type: 'text', text: 'What is KDB in RDTR?' }],
    },
    {
      id: 'msg-assistant-1',
      role: 'assistant',
      parts: [{ type: 'text', text: 'KDB is Koefisien Dasar Bangunan.' }],
    },
  ]

  return {
    chat: {
      messages,
      status: 'ready',
      error: undefined,
      sendMessage: mock.fn(),
      stop: mock.fn(),
      setMessages: mock.fn(),
      regenerate: mock.fn(),
      clearError: mock.fn(),
    },
    draft: '',
    setDraft: mock.fn(),
    send: mock.fn(async () => {}),
    stop: mock.fn(),
    retry: mock.fn(async () => {}),
    startOver: mock.fn(),
    turn: { busy: false, canSend: true, failure: null },
    activity: null,
    thread: {
      id: 'thread-1',
      loading: false,
      error: null,
      open: mock.fn(async () => {}),
      reset: mock.fn(),
      retryOpen: mock.fn(async () => {}),
    },
    mentions: {
      documents: [],
      mentioned: [],
      add: mock.fn(),
      remove: mock.fn(),
    },
    tools: {
      webSearch: false,
      setWebSearch: mock.fn(),
      librarySearch: true,
      setLibrarySearch: mock.fn(),
      hasReadyLibraryDocuments: true,
    },
    document: {
      active: null,
      included: false,
      toggleIncluded: mock.fn(),
    },
  } as unknown as ChatSession
}

describe('AI Chat typography and @container/chat scaling', () => {
  afterEach(cleanup)

  it('adds @container/chat on ChatPanel and scales prose and composer text across container breakpoints', () => {
    const { container } = render(
      <ChatPanel
        session={sessionFixture()}
        threads={threadsFixture()}
        view="thread"
        onViewChange={mock.fn()}
        onCollapse={mock.fn()}
      />,
    )

    const chatContainer = container.querySelector('.\\@container\\/chat')

    assert.ok(chatContainer)

    const headerTitle = screen.getByText('AI Chat')

    assert.ok(headerTitle.className.split(/\s+/).includes('2xl:text-[15px]'))

    const userText = screen.getByText('What is KDB in RDTR?')
    const userClasses = userText.className.split(/\s+/)

    assert.ok(userClasses.includes('text-sm'))
    assert.ok(userClasses.includes('@min-[400px]/chat:text-[15px]'))
    assert.ok(userClasses.includes('@min-[480px]/chat:text-base'))

    const assistantProse = screen.getByText('KDB is Koefisien Dasar Bangunan.').closest('.min-w-0')
    const proseClasses = assistantProse?.className.split(/\s+/) ?? []

    assert.ok(proseClasses.includes('text-sm'))
    assert.ok(proseClasses.includes('@min-[400px]/chat:text-[15px]'))
    assert.ok(proseClasses.includes('@min-[480px]/chat:text-base'))

    const composer = screen.getByRole('combobox')
    const composerClasses = composer.className.split(/\s+/)

    assert.ok(composerClasses.includes('text-sm'))
    assert.ok(composerClasses.includes('@min-[400px]/chat:text-[15px]'))
    assert.ok(composerClasses.includes('@min-[480px]/chat:text-base'))

    assert.equal(container.innerHTML.includes('text-[10px]'), false)
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
  })

  it('enforces a 12px typography floor on ChatSourcesCard and LibraryMentionMenu', () => {
    const sourcesRender = render(
      <ChatSourcesCard
        sources={[
          {
            kind: 'library',
            documentId: 'doc-1',
            documentTitle: 'Perwali 89/2024',
            heading: 'Pasal 12',
            pageStart: 4,
            pageEnd: 5,
            quote: 'KDB maksimum adalah 60%.',
            ref: 1,
          },
          {
            kind: 'web',
            title: 'JDIH Surabaya',
            url: 'https://jdih.surabaya.go.id',
            snippet: 'Official portal',
          },
        ]}
      />,
    )

    assert.equal(sourcesRender.container.innerHTML.includes('text-[10px]'), false)
    assert.equal(sourcesRender.container.innerHTML.includes('text-[11px]'), false)
    sourcesRender.unmount()

    const mentionRender = render(
      <LibraryMentionMenu
        listboxId="mentions-list"
        options={[
          {
            id: 'doc-1',
            title: 'Perwali 89/2024',
            ingestStatus: 'ingesting',
          },
        ]}
        totalDocuments={1}
        activeId={null}
        onActivate={mock.fn()}
        onSelect={mock.fn()}
      />,
    )

    assert.equal(mentionRender.container.innerHTML.includes('text-[10px]'), false)
    assert.equal(mentionRender.container.innerHTML.includes('text-[11px]'), false)
  })
})
