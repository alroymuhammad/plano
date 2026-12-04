import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import type { LibraryDocument } from '../types'
import { LibraryDocumentRow } from './library-document-row'

const document: LibraryDocument = {
  id: 'doc-1',
  title: 'Perda Surabaya 8/2018',
  ingestStatus: 'ready',
  ingestError: null,
  pageCount: 12,
  createdAt: '2026-12-01T00:00:00.000Z',
}

describe('LibraryDocumentRow', () => {
  afterEach(cleanup)

  it('keeps the actions button visible on touch devices without hover', () => {
    render(
      <LibraryDocumentRow
        document={document}
        onRename={mock.fn(async () => {})}
        onRetry={mock.fn(async () => {})}
        onFinishDelete={mock.fn(async () => {})}
        onRequestDelete={mock.fn()}
        onAddToChat={mock.fn()}
      />,
    )

    const actions = screen.getByRole('button', { name: `Actions for ${document.title}` })

    assert.match(actions.className, /(^|\s)group-hover:opacity-100(\s|$)/)
    assert.match(actions.className, /(^|\s)\[@media\(hover:none\)\]:opacity-100(\s|$)/)
  })

  it('clamps long unbreakable titles to two lines and keeps actions and Add to chat constrained', () => {
    const longTitle =
      'Peraturan_Wali_Kota_Surabaya_Nomor_89_Tahun_2024_Tentang_RDTR_Unbreakable_Filename_200chars_0123456789012345678901234567890123456789.pdf'

    render(
      <LibraryDocumentRow
        document={{ ...document, title: longTitle }}
        onRename={mock.fn(async () => {})}
        onRetry={mock.fn(async () => {})}
        onFinishDelete={mock.fn(async () => {})}
        onRequestDelete={mock.fn()}
        onAddToChat={mock.fn()}
      />,
    )

    const actions = screen.getByRole('button', { name: `Actions for ${longTitle}` })
    const addToChat = screen.getByRole('button', { name: `Add ${longTitle} to chat` })
    const titleSpan = screen.getByText(longTitle)
    const row = actions.closest('.group')

    assert.ok(row?.className.split(/\s+/).includes('min-w-0'))

    const titleClasses = titleSpan.className.split(/\s+/)
    assert.ok(titleClasses.includes('line-clamp-2'))
    assert.ok(titleClasses.includes('wrap-anywhere'))
    assert.ok(!titleClasses.includes('truncate'))
    assert.equal(titleSpan.getAttribute('title'), longTitle)

    assert.ok(actions.className.split(/\s+/).includes('top-1.5'))
    assert.ok(addToChat)

    const metaRow = addToChat.parentElement
    const metaClasses = metaRow?.className.split(/\s+/) ?? []
    assert.ok(metaClasses.includes('min-w-0'))
    assert.ok(metaClasses.includes('flex-wrap'))
  })

  it('wraps long ingestion error messages containing unbreakable URLs', () => {
    const errorUrl =
      'Failed to fetch https://peraturan.bpk.go.id/Download/123456789/VeryLongUnbreakableRegulatoryDocumentFilenameWithoutAnySpacesOrHyphens.pdf'

    render(
      <LibraryDocumentRow
        document={{ ...document, ingestStatus: 'failed', ingestError: errorUrl }}
        onRename={mock.fn(async () => {})}
        onRetry={mock.fn(async () => {})}
        onFinishDelete={mock.fn(async () => {})}
        onRequestDelete={mock.fn()}
        onAddToChat={mock.fn()}
      />,
    )

    const errorEl = screen.getByText(errorUrl)
    const errorClasses = errorEl.className.split(/\s+/)

    assert.ok(errorClasses.includes('wrap-anywhere'))
    assert.ok(errorClasses.includes('min-w-0'))
  })

  it('formats page counts with locale thousands separators and tabular-nums', () => {
    render(
      <LibraryDocumentRow
        document={{ ...document, pageCount: 1284 }}
        onRename={mock.fn(async () => {})}
        onRetry={mock.fn(async () => {})}
        onFinishDelete={mock.fn(async () => {})}
        onRequestDelete={mock.fn()}
        onAddToChat={mock.fn()}
      />,
    )

    const pageCount = screen.getByText('1,284 pages')

    assert.ok(pageCount.className.split(/\s+/).includes('tabular-nums'))
  })

  it('enforces a 12px typography floor and 2xl wide-screen text scaling', () => {
    const { container } = render(
      <LibraryDocumentRow
        document={document}
        onRename={mock.fn(async () => {})}
        onRetry={mock.fn(async () => {})}
        onFinishDelete={mock.fn(async () => {})}
        onRequestDelete={mock.fn()}
        onAddToChat={mock.fn()}
      />,
    )

    const title = screen.getByText(document.title)
    const statusBadge = screen.getByText('Ready')
    const pageCount = screen.getByText('12 pages')
    const addToChat = screen.getByRole('button', { name: `Add ${document.title} to chat` })

    assert.ok(title.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(statusBadge.className.split(/\s+/).includes('text-xs'))
    assert.ok(pageCount.className.split(/\s+/).includes('text-xs'))
    assert.ok(pageCount.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.ok(addToChat.className.split(/\s+/).includes('text-xs'))
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
  })
})
