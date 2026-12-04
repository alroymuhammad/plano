import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { useState } from 'react'
import type { Editor } from '@tiptap/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DocumentEditor } from './document-editor'
import { DocumentFormatToolbar } from './document-toolbar'

/** The top bar's toolbar beside the page it formats, wired the way the workspace layout wires them. */
function Workspace({ content }: { content: string }) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [titleFocused, setTitleFocused] = useState(false)

  return (
    <>
      <DocumentFormatToolbar editor={editor} disabled={titleFocused} />
      <DocumentEditor
        title="Zoning memo"
        content={content}
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onTitleFocusChange={setTitleFocused}
        onContentChange={() => {}}
        onEditor={setEditor}
      />
    </>
  )
}

function renderWorkspace(content: string) {
  render(<Workspace content={content} />)

  return { content: screen.getByLabelText('Document content') }
}

const MARK_AND_LIST_NAMES = ['Bold', 'Italic', 'Bulleted list', 'Numbered list']

/** The Subheading toggle is pressed while the line is a Subheading. */
function headingToggle() {
  return screen.getByRole('button', { name: 'Subheading' })
}

function controls() {
  return [
    headingToggle(),
    ...MARK_AND_LIST_NAMES.map((name) => screen.getByRole('button', { name })),
  ]
}

describe('DocumentFormatToolbar without an editor', () => {
  afterEach(cleanup)

  it('renders every control disabled, in the same layout', () => {
    render(<DocumentFormatToolbar editor={null} disabled={false} />)

    assert.ok(screen.getByRole('toolbar', { name: 'Document formatting' }))
    for (const control of controls()) {
      assert.equal(control.hasAttribute('disabled'), true, control.textContent ?? '')
    }
  })
})

describe('DocumentFormatToolbar Subheading toggle', () => {
  afterEach(cleanup)

  it('is not pressed on a Normal text line', () => {
    renderWorkspace('Body text.')

    assert.equal(headingToggle().getAttribute('aria-pressed'), 'false')
  })

  it('is pressed on a Subheading line', () => {
    renderWorkspace('## Scope')

    assert.equal(headingToggle().getAttribute('aria-pressed'), 'true')
  })

  it('turns the line into a Subheading and shows it pressed', async () => {
    const { content } = renderWorkspace('Body text.')

    fireEvent.click(headingToggle())

    await waitFor(() => assert.equal(headingToggle().getAttribute('aria-pressed'), 'true'))
    assert.equal(content.querySelector('h2')?.textContent, 'Body text.')
  })

  it('turns a Subheading back into Normal text when pressed again', async () => {
    const { content } = renderWorkspace('## Scope')

    fireEvent.click(headingToggle())

    await waitFor(() => assert.equal(headingToggle().getAttribute('aria-pressed'), 'false'))
    assert.equal(content.querySelector('h2'), null)
  })

  it('keeps the editor focused after the toggle is pressed', async () => {
    const { content } = renderWorkspace('Body text.')

    fireEvent.click(headingToggle())

    await waitFor(() => assert.equal(document.activeElement, content))
  })
})

describe('DocumentFormatToolbar marks and lists', () => {
  afterEach(cleanup)

  it('bold formats the selected text and shows the pressed state', () => {
    renderWorkspace('Alpha')

    const bold = screen.getByRole('button', { name: 'Bold' })

    assert.equal(bold.getAttribute('aria-pressed'), 'false')
    fireEvent.click(bold)
    assert.equal(bold.getAttribute('aria-pressed'), 'true')
  })

  it('italic toggles on and off from the toolbar', () => {
    renderWorkspace('Alpha')

    const italic = screen.getByRole('button', { name: 'Italic' })

    fireEvent.click(italic)
    assert.equal(italic.getAttribute('aria-pressed'), 'true')
    fireEvent.click(italic)
    assert.equal(italic.getAttribute('aria-pressed'), 'false')
  })

  it('turns the line into a bulleted or numbered list and reports it as pressed', () => {
    renderWorkspace('Alpha')

    const bulleted = screen.getByRole('button', { name: 'Bulleted list' })
    const numbered = screen.getByRole('button', { name: 'Numbered list' })

    fireEvent.click(bulleted)
    assert.equal(bulleted.getAttribute('aria-pressed'), 'true')

    fireEvent.click(numbered)
    assert.equal(numbered.getAttribute('aria-pressed'), 'true')
    assert.equal(bulleted.getAttribute('aria-pressed'), 'false')
  })

  it('keeps the editor focused after a mark is toggled', () => {
    const { content } = renderWorkspace('Alpha')

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))

    assert.equal(document.activeElement, content)
  })
})

describe('DocumentFormatToolbar disabled state', () => {
  afterEach(cleanup)

  it('is disabled while the title field has focus and enabled again after it blurs', () => {
    renderWorkspace('Alpha')

    const title = screen.getByRole('textbox', { name: 'Document title' })

    fireEvent.focus(title)
    for (const control of controls()) {
      assert.equal(control.hasAttribute('disabled'), true, control.textContent)
    }

    fireEvent.blur(title)
    assert.equal(screen.getByRole('button', { name: 'Bold' }).hasAttribute('disabled'), false)
  })
})

describe('DocumentFormatToolbar container gating', () => {
  afterEach(cleanup)

  it('gates visibility on @container/main width (>=640px) instead of viewport md:', () => {
    render(<DocumentFormatToolbar editor={null} disabled={false} />)

    const toolbar = screen.getByRole('toolbar', { name: 'Document formatting' })
    const classes = toolbar.className.split(/\s+/)

    assert.ok(classes.includes('hidden'))
    assert.ok(classes.includes('@min-[640px]/main:flex'))
    assert.equal(
      classes.some((name) => name.startsWith('md:')),
      false,
    )
  })
})
