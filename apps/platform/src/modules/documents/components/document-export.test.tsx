import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DocumentExport } from './document-export'

type Download = { fileName: string; blob: Blob }

/** Captures each file the Export button downloads, instead of navigating the test page. */
function captureDownloads(): Download[] {
  const downloads: Download[] = []

  mock.method(URL, 'createObjectURL', (blob: Blob) => {
    downloads.push({ fileName: '', blob })

    return `blob:test/${downloads.length}`
  })
  mock.method(URL, 'revokeObjectURL', () => {})
  mock.method(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    downloads[downloads.length - 1].fileName = this.download
  })

  return downloads
}

function openMenu() {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Export' }), {
    button: 0,
    ctrlKey: false,
  })
}

describe('DocumentExport', () => {
  afterEach(() => {
    cleanup()
    mock.restoreAll()
  })

  it('sits directly in the header and offers Word and Markdown', () => {
    render(<DocumentExport title="Zoning memo" markdown="Body text." />)

    assert.ok(screen.getByRole('button', { name: 'Export' }))
    openMenu()

    assert.deepEqual(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
      ['Word (.docx)', 'Markdown (.md)'],
    )
  })

  it('downloads the current Markdown as <title>.md', async () => {
    const downloads = captureDownloads()

    render(<DocumentExport title="Zoning memo" markdown={'## Scope\n\nBody **text** [1].'} />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Markdown (.md)' }))

    await waitFor(() => assert.equal(downloads.length, 1))
    assert.equal(downloads[0].fileName, 'Zoning memo.md')
    assert.equal(
      await downloads[0].blob.text(),
      '# Zoning memo\n\n## Scope\n\nBody **text** [1].\n',
    )
  })

  it('names an untitled document Untitled', async () => {
    const downloads = captureDownloads()

    render(<DocumentExport title="" markdown="Body." />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Markdown (.md)' }))

    await waitFor(() => assert.equal(downloads.length, 1))
    assert.equal(downloads[0].fileName, 'Untitled.md')
  })

  it('returns focus to the Export button when the menu closes with Escape', async () => {
    render(<DocumentExport title="Zoning memo" markdown="Body." />)
    openMenu()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    await waitFor(() => assert.equal(screen.queryByRole('menu'), null))
    assert.equal(document.activeElement, screen.getByRole('button', { name: 'Export' }))
  })
})
