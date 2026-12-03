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
})
