import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import type { DocumentsListController } from '../hooks/use-documents-list'
import { DocumentsPanel } from './documents-panel'

function listFixture(title = 'Zoning memo'): DocumentsListController {
  return {
    status: 'ready',
    documents: [
      {
        id: 'doc-1',
        title,
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T08:00:00.000Z',
      },
    ],
    rename: mock.fn(),
  } as unknown as DocumentsListController
}

/** The panel's Links need a router in context; the memory history keeps it off the browser. */
function renderPanel(title = 'Zoning memo') {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(
    <RouterContextProvider router={router}>
      <DocumentsPanel
        documentsList={listFixture(title)}
        activeId={undefined}
        onBack={mock.fn()}
        onDelete={mock.fn(async () => {})}
      />
    </RouterContextProvider>,
  )

  return screen.getByRole('button', { name: `Actions for ${title}` })
}

describe('DocumentsPanel list', () => {
  afterEach(cleanup)

  it('fills the sidebar width instead of a fixed 16rem', () => {
    const action = renderPanel()
    const list = action.closest('.group')?.parentElement
    const classes = list?.className.split(/\s+/) ?? []

    assert.ok(classes.includes('w-full'))
    assert.ok(!classes.includes('w-64'))
  })

  it('keeps the row actions visible on touch screens, which have no hover', () => {
    const action = renderPanel()
    const classes = action.className.split(/\s+/)

    assert.ok(classes.includes('[@media(hover:none)]:opacity-100'))
    assert.ok(classes.includes('group-hover:opacity-100'))
  })

  it('constrains the scroll viewport and clamps long unbreakable titles to two lines with top-aligned actions', () => {
    const longTitle =
      'Peraturan_Wali_Kota_Surabaya_Nomor_89_Tahun_2024_Tentang_Rencana_Detail_Tata_Ruang_Bagian_Wilayah_Perkotaan_SuperLongUnbreakableRegulationFilenameWithoutSpaces_200chars'
    const action = renderPanel(longTitle)
    const row = action.closest('.group')
    const scrollArea = row?.closest('[data-slot="scroll-area"]')
    const link = screen.getByRole('link', { name: new RegExp(longTitle) })
    const titleSpan = screen.getByText(longTitle)

    assert.ok(scrollArea?.className.includes('[&_[data-slot=scroll-area-viewport]>div]:block!'))

    const rowClasses = row?.className.split(/\s+/) ?? []
    assert.ok(rowClasses.includes('min-w-0'))

    const linkClasses = link.className.split(/\s+/)
    assert.ok(linkClasses.includes('whitespace-normal'))
    assert.ok(linkClasses.includes('min-w-0'))
    assert.ok(linkClasses.includes('shrink'))

    const titleClasses = titleSpan.className.split(/\s+/)
    assert.ok(titleClasses.includes('line-clamp-2'))
    assert.ok(titleClasses.includes('wrap-anywhere'))
    assert.ok(!titleClasses.includes('truncate'))
    assert.equal(titleSpan.getAttribute('title'), longTitle)

    const actionClasses = action.className.split(/\s+/)
    assert.ok(actionClasses.includes('top-1.5'))
    assert.ok(!actionClasses.includes('top-1/2'))
  })

  it('enforces a 12px typography floor and 2xl wide-screen text scaling', () => {
    const action = renderPanel('Zoning memo')
    const row = action.closest('.group')
    const titleSpan = screen.getByText('Zoning memo')
    const timestampSpan = titleSpan.nextElementSibling
    const backButton = screen.getByRole('button', { name: 'Documents' })

    assert.ok(titleSpan.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(backButton.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(timestampSpan?.className.split(/\s+/).includes('text-xs'))
    assert.ok(timestampSpan?.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.equal(row?.innerHTML.includes('text-[11px]'), false)
    assert.equal(row?.innerHTML.includes('text-[10px]'), false)
  })
})
