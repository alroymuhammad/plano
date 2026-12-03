import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import type { FindDocumentsController } from '../hooks/use-find-documents'
import { FindDocumentsPanel } from './find-documents-panel'

function findDocumentsFixture(): FindDocumentsController {
  return {
    state: { kind: 'empty' },
    query: '',
    setQuery: mock.fn(),
    filter: 'all',
    setFilter: mock.fn(),
    search: mock.fn(),
    clear: mock.fn(),
    stop: mock.fn(),
    recentSearches: [],
    removeRecentSearch: mock.fn(),
    clearRecentSearches: mock.fn(),
  } as unknown as FindDocumentsController
}

describe('FindDocumentsPanel', () => {
  afterEach(cleanup)

  it('lets the body fill the sidebar instead of a fixed 16rem', () => {
    render(<FindDocumentsPanel findDocuments={findDocumentsFixture()} onBack={mock.fn()} />)

    const body = screen.getByText(/Search for Kota Surabaya/).closest('.px-3')

    assert.ok(body)
    assert.ok(body.classList.contains('w-full'))
    assert.ok(!body.classList.contains('w-64'))
  })
})
