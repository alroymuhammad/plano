import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import type { LibraryController } from '../hooks/use-library'
import { LibraryPanel } from './library-panel'

function libraryFixture(): LibraryController {
  return {
    documents: [
      {
        id: 'doc-1',
        title: 'Perda Surabaya 8/2018',
        ingestStatus: 'ready',
        ingestError: null,
        pageCount: 12,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    status: 'ready',
    pollError: null,
    uploading: false,
    notices: [],
    upload: mock.fn(async () => []),
    rename: mock.fn(async () => {}),
    retry: mock.fn(async () => {}),
    remove: mock.fn(async () => {}),
    refresh: mock.fn(async () => {}),
    dismissNotices: mock.fn(),
    dismissPollError: mock.fn(),
  } as unknown as LibraryController
}

describe('LibraryPanel', () => {
  afterEach(cleanup)

  it('lets the document list fill the sidebar instead of a fixed 16rem', () => {
    render(<LibraryPanel library={libraryFixture()} onBack={mock.fn()} onAddToChat={mock.fn()} />)

    const list = screen.getByLabelText('Library Documents')

    assert.ok(list.classList.contains('w-full'))
    assert.ok(!list.classList.contains('w-64'))
  })

  it('enforces a 12px typography floor and 2xl wide-screen text scaling', () => {
    const { container } = render(
      <LibraryPanel library={libraryFixture()} onBack={mock.fn()} onAddToChat={mock.fn()} />,
    )

    const backButton = screen.getByRole('button', { name: 'Library' })
    const count = screen.getByText('1/30')
    const hint = screen.getByText(/Drop up to/)

    assert.ok(backButton.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(count.className.split(/\s+/).includes('text-xs'))
    assert.ok(count.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.ok(hint.className.split(/\s+/).includes('text-xs'))
    assert.ok(hint.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
  })
})
