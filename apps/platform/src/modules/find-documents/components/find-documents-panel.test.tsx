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

  it('enforces a 12px typography floor and 2xl wide-screen text scaling across results and recent searches', () => {
    const controller = {
      ...findDocumentsFixture(),
      recentSearches: ['RTRW Surabaya'],
      state: {
        kind: 'found',
        prompt: 'RTRW Surabaya',
        result: {
          documents: [
            {
              title: 'Perda Kota Surabaya Nomor 12 Tahun 2014',
              level: 'perda',
              sourceCredibility: 'official',
              relevance: 'Primary spatial plan regulation for Surabaya.',
              pdfUrl: 'https://jdih.surabaya.go.id/perda-12-2014.pdf',
              url: 'https://jdih.surabaya.go.id/perda-12-2014',
            },
          ],
          levels: [{ level: 'perda', reason: '' }],
          notFound: ['RDTR Kecamatan Tegalsari'],
        },
      },
    } as unknown as FindDocumentsController

    const { container } = render(
      <FindDocumentsPanel findDocuments={controller} onBack={mock.fn()} />,
    )

    const backButton = screen.getByRole('button', { name: 'Find Documents' })
    const resultTitle = screen.getByRole('heading', {
      name: 'Perda Kota Surabaya Nomor 12 Tahun 2014',
    })
    const relevance = screen.getByText('Primary spatial plan regulation for Surabaya.')

    assert.ok(backButton.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(resultTitle.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(relevance.className.split(/\s+/).includes('text-xs'))
    assert.ok(relevance.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
    assert.equal(container.innerHTML.includes('text-[10.5px]'), false)
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
    assert.equal(container.innerHTML.includes('text-[11.5px]'), false)
  })
})
