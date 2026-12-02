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

/** The style picker trigger names the current block, so it is found by either style. */
function stylePicker() {
  return screen.getByRole('button', { name: /^(Normal text|Subheading)$/ })
}

function controls() {
  return [stylePicker(), ...MARK_AND_LIST_NAMES.map((name) => screen.getByRole('button', { name }))]
}

function openStylePicker() {
  fireEvent.pointerDown(stylePicker(), { button: 0, ctrlKey: false })
}

describe('DocumentFormatToolbar without an editor', () => {
  afterEach(cleanup)

  it('renders every control disabled, in the same layout', () => {
    render(<DocumentFormatToolbar editor={null} disabled={false} />)

    assert.ok(screen.getByRole('toolbar', { name: 'Document formatting' }))
    for (const control of controls()) {
      assert.equal(control.hasAttribute('disabled'), true, control.textContent)
    }
  })
})

describe('DocumentFormatToolbar style picker', () => {
  afterEach(cleanup)

  it('names the current block, and shows Subheading and Normal text in their own sizes', () => {
    renderWorkspace('Body text.')

    assert.equal(stylePicker().textContent, 'Normal text')

    openStylePicker()

    assert.ok(
      screen.getByRole('menuitemradio', { name: 'Subheading' }).className.includes('text-[20px]'),
    )
    assert.ok(
      screen.getByRole('menuitemradio', { name: 'Normal text' }).className.includes('text-[16px]'),
    )
  })

  it('switches the line to Subheading from the menu, and the trigger follows', async () => {
    const { content } = renderWorkspace('Body text.')

    openStylePicker()
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Subheading' }))

    await waitFor(() => assert.equal(stylePicker().textContent, 'Subheading'))
    assert.equal(content.querySelector('h2')?.textContent, 'Body text.')
  })

  it('switches back to Normal text from the menu', async () => {
    const { content } = renderWorkspace('## Scope')

    assert.equal(stylePicker().textContent, 'Subheading')

    openStylePicker()
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Normal text' }))

    await waitFor(() => assert.equal(stylePicker().textContent, 'Normal text'))
    assert.equal(content.querySelector('h2'), null)
  })

  it('returns focus to the editor after picking a style, not to the picker', async () => {
    const { content } = renderWorkspace('Body text.')

    openStylePicker()
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Subheading' }))

    await waitFor(() => assert.equal(stylePicker().textContent, 'Subheading'))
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
