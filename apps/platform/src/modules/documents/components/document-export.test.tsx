import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DocumentExport } from './document-editor'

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
    Reflect.deleteProperty(window, 'print')
  })

  it('sits directly in the header and offers Word, Markdown, and PDF', () => {
    render(<DocumentExport title="Zoning memo" markdown="Body text." />)

    assert.ok(screen.getByRole('button', { name: 'Export' }))
    openMenu()

    assert.deepEqual(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
      ['Word (.docx)', 'Markdown (.md)', 'PDF (.pdf)'],
    )
  })

  it('opens the browser print dialog for PDF and downloads nothing', async () => {
    const downloads = captureDownloads()
    const print = mock.fn(() => {})

    /* happy-dom has no window.print, so the stub is installed directly and removed after the test. */
    Object.assign(window, { print })

    render(<DocumentExport title="Zoning memo" markdown="Body." />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }))

    await waitFor(() => assert.equal(print.mock.callCount(), 1))
    assert.equal(downloads.length, 0)
  })

  it('names the printed PDF after the document and restores the page title afterwards', async () => {
    let titleWhilePrinting = ''
    const print = mock.fn(() => {
      titleWhilePrinting = document.title
    })

    Object.assign(window, { print })
    document.title = 'Analyst workspace'

    render(<DocumentExport title="Zoning memo" markdown="Body." />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }))

    await waitFor(() => assert.equal(print.mock.callCount(), 1))
    assert.equal(titleWhilePrinting, 'Zoning memo')
    assert.equal(document.title, 'Analyst workspace')
  })

  it('names an untitled PDF Untitled', async () => {
    let titleWhilePrinting = ''
    const print = mock.fn(() => {
      titleWhilePrinting = document.title
    })

    Object.assign(window, { print })

    render(<DocumentExport title="  " markdown="Body." />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }))

    await waitFor(() => assert.equal(print.mock.callCount(), 1))
    assert.equal(titleWhilePrinting, 'Untitled')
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
