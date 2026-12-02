import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { useState } from 'react'
import type { Editor } from '@tiptap/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DocumentEditor } from './document-editor'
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

/** The Export menu in the top bar, next to a live editor holding the given content. */
function renderExport({ title, content }: { title: string; content: string }) {
  function Top() {
    const [editor, setEditor] = useState<Editor | null>(null)

    return (
      <>
        <DocumentExport title={title} editor={editor} />
        <DocumentEditor
          title={title}
          content={content}
          hint=""
          onTitleChange={() => {}}
          onTitleCommit={() => {}}
          onTitleFocusChange={() => {}}
          onContentChange={() => {}}
          onEditor={setEditor}
        />
      </>
    )
  }

  render(<Top />)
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

  it('sits in the top bar and offers Word, Markdown, and PDF', () => {
    renderExport({ title: 'Zoning memo', content: 'Body text.' })

    assert.ok(screen.getByRole('button', { name: 'Export' }))
    openMenu()

    assert.deepEqual(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
      ['Word (.docx)', 'Markdown (.md)', 'PDF (.pdf)'],
    )
  })

  it('is disabled until the editor exists', () => {
    render(<DocumentExport title="Zoning memo" editor={null} />)

    assert.equal(screen.getByRole('button', { name: 'Export' }).hasAttribute('disabled'), true)
  })

  it('opens the browser print dialog for PDF and downloads nothing', async () => {
    const downloads = captureDownloads()
    const print = mock.fn(() => {})

    /* happy-dom has no window.print, so the stub is installed directly and removed after the test. */
    Object.assign(window, { print })

    renderExport({ title: 'Zoning memo', content: 'Body.' })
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

    renderExport({ title: 'Zoning memo', content: 'Body.' })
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

    renderExport({ title: '  ', content: 'Body.' })
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }))

    await waitFor(() => assert.equal(print.mock.callCount(), 1))
    assert.equal(titleWhilePrinting, 'Untitled')
  })

  it('downloads the editor Markdown as <title>.md', async () => {
    const downloads = captureDownloads()

    renderExport({ title: 'Zoning memo', content: '## Scope\n\nBody **text**.' })
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Markdown (.md)' }))

    await waitFor(() => assert.equal(downloads.length, 1))
    assert.equal(downloads[0].fileName, 'Zoning memo.md')
    assert.equal(await downloads[0].blob.text(), '# Zoning memo\n\n## Scope\n\nBody **text**.\n')
  })

  it('names an untitled document Untitled', async () => {
    const downloads = captureDownloads()

    renderExport({ title: '', content: 'Body.' })
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Markdown (.md)' }))

    await waitFor(() => assert.equal(downloads.length, 1))
    assert.equal(downloads[0].fileName, 'Untitled.md')
  })

  it('returns focus to the Export button when the menu closes with Escape', async () => {
    renderExport({ title: 'Zoning memo', content: 'Body.' })
    openMenu()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    await waitFor(() => assert.equal(screen.queryByRole('menu'), null))
    assert.equal(document.activeElement, screen.getByRole('button', { name: 'Export' }))
  })
})
