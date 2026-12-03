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

function listFixture(): DocumentsListController {
  return {
    status: 'ready',
    documents: [
      {
        id: 'doc-1',
        title: 'Zoning memo',
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T08:00:00.000Z',
      },
    ],
    rename: mock.fn(),
  } as unknown as DocumentsListController
}

/** The panel's Links need a router in context; the memory history keeps it off the browser. */
function renderPanel() {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(
    <RouterContextProvider router={router}>
      <DocumentsPanel
        documentsList={listFixture()}
        activeId={undefined}
        onBack={mock.fn()}
        onDelete={mock.fn(async () => {})}
      />
    </RouterContextProvider>,
  )

  return screen.getByRole('button', { name: 'Actions for Zoning memo' })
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
})
