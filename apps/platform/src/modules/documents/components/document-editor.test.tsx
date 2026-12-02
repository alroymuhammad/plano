import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import type { Editor } from '@tiptap/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DocumentEditor } from './document-editor'

type Props = {
  content: string
  onContentChange?: ContentChange
}

type ContentChange = ReturnType<typeof mock.fn<(value: string) => void>>

function renderEditor({ content, onContentChange = mock.fn<(value: string) => void>() }: Props) {
  let editor: Editor | null = null
  const view = render(
    <DocumentEditor
      title="Zoning memo"
      content={content}
      hint="Changes save automatically"
      onTitleChange={() => {}}
      onTitleCommit={() => {}}
      onContentChange={onContentChange}
      onEditor={(next) => {
        editor = next
      }}
    />,
  )

  function current(): Editor {
    assert.ok(editor, 'editor is mounted')

    return editor
  }

  return { ...view, editor: current, onContentChange }
}

function headingLevels() {
  return screen.getAllByRole('heading').map((heading) => heading.tagName)
}

describe('DocumentEditor styles', () => {
  afterEach(cleanup)

  it('offers Subheading, Body, bold, italic and lists, and no other formatting', () => {
    const { editor } = renderEditor({ content: '## Scope\n\nBody text.' })

    for (const name of ['Subheading', 'Body', 'Bold', 'Italic', 'Bullet list', 'Numbered list']) {
      assert.ok(screen.getByRole('button', { name }), name)
    }

    assert.deepEqual(Object.keys(editor().schema.nodes).sort(), [
      'bulletList',
      'doc',
      'heading',
      'listItem',
      'orderedList',
      'paragraph',
      'text',
    ])
    assert.deepEqual(Object.keys(editor().schema.marks).sort(), ['bold', 'italic'])
  })

  it('switches a line between Subheading and Body from the style picker', () => {
    const { editor } = renderEditor({ content: 'Body text.' })

    editor().commands.setTextSelection(1)
    fireEvent.click(screen.getByRole('button', { name: 'Subheading' }))

    assert.equal(editor().getMarkdown().trimEnd(), '## Body text.')
    assert.equal(
      screen.getByRole('button', { name: 'Subheading' }).getAttribute('aria-pressed'),
      'true',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Body' }))

    assert.equal(editor().getMarkdown().trimEnd(), 'Body text.')
  })

  it('bold and italic format the selected text from the toolbar', () => {
    const { editor } = renderEditor({ content: 'Alpha' })

    editor().commands.setTextSelection({ from: 1, to: 6 })
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))

    assert.equal(editor().getMarkdown().trimEnd(), '**Alpha**')
  })

  it('turns the line into a bullet or numbered list from the toolbar', () => {
    const { editor } = renderEditor({ content: 'Alpha' })

    editor().commands.setTextSelection(1)
    fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))

    assert.equal(editor().getMarkdown().trimEnd(), '- Alpha')

    fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Numbered list' }))

    assert.equal(editor().getMarkdown().trimEnd(), '1. Alpha')
  })

  it('returns focus to the editor after a toolbar click', () => {
    const { editor } = renderEditor({ content: 'Alpha' })

    editor().commands.setTextSelection(1)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))

    assert.ok(document.activeElement === editor().view.dom, 'the editor has focus after the click')
  })

  it('loads existing Markdown text unchanged', () => {
    const content = '## Scope\n\nFirst paragraph.\n\n- one\n- two'
    const { editor, onContentChange } = renderEditor({ content })

    assert.equal(editor().getMarkdown().trimEnd(), content)
    assert.equal(onContentChange.mock.callCount(), 0)
  })

  it('emits Markdown when the text changes', () => {
    const { editor, onContentChange } = renderEditor({ content: 'Start' })

    editor().chain().focus('end').insertContent(' more').run()

    assert.equal(onContentChange.mock.calls.at(-1)?.arguments[0], 'Start more')
  })

  it('counts words from the text, not the Markdown symbols', () => {
    renderEditor({ content: '## Scope\n\n- one two\n- three' })

    assert.ok(screen.getByText('4 words'))
  })
})

describe('DocumentEditor heading normalisation', () => {
  afterEach(cleanup)

  it('loads other heading levels as Subheading without emitting a change', () => {
    const { editor, onContentChange } = renderEditor({ content: '# Title\n\n### Sub\n\nBody' })

    assert.deepEqual(headingLevels(), ['H2', 'H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Title\n\n## Sub\n\nBody')
    assert.equal(onContentChange.mock.callCount(), 0)
  })

  it('turns pasted HTML headings into Subheading', () => {
    const { editor } = renderEditor({ content: '' })

    editor().view.pasteHTML('<h1>Big</h1><h3>Small</h3><p>Body</p>')

    assert.deepEqual(headingLevels(), ['H2', 'H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Big\n\n## Small\n\nBody')
  })

  it('turns pasted Markdown headings into Subheading', () => {
    const { editor } = renderEditor({ content: '' })

    editor().view.pasteText('# Plain heading')

    assert.deepEqual(headingLevels(), ['H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Plain heading')
  })
})

describe('DocumentEditor external append', () => {
  afterEach(cleanup)

  it('re-syncs an appended block without moving the cursor or losing undo', () => {
    const { editor, rerender, onContentChange } = renderEditor({ content: 'First paragraph.' })

    editor().chain().setTextSelection(6).insertContent('X').run()

    const typed = editor().getMarkdown().trimEnd()
    const cursor = editor().state.selection.from

    rerender(
      <DocumentEditor
        title="Zoning memo"
        content={`${typed}\n\n### Added`}
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onContentChange={onContentChange}
        onEditor={() => {}}
      />,
    )

    assert.equal(editor().state.selection.from, cursor)
    assert.deepEqual(headingLevels(), ['H2'])
    assert.equal(onContentChange.mock.calls.at(-1)?.arguments[0], 'FirstX paragraph.\n\n## Added')

    editor().commands.undo()

    assert.equal(editor().getMarkdown().trimEnd(), 'First paragraph.\n\n## Added')
  })
})

describe('DocumentEditor export', () => {
  afterEach(cleanup)

  it('offers Word, Markdown, and PDF export from the document header', () => {
    renderEditor({ content: 'Body text.' })

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Export' }), {
      button: 0,
      ctrlKey: false,
    })

    assert.deepEqual(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
      ['Word (.docx)', 'Markdown (.md)', 'PDF (.pdf)'],
    )
  })
})

describe('DocumentEditor text display', () => {
  afterEach(cleanup)

  function editorClasses() {
    return screen.getByLabelText('Document content').className.split(/\s+/)
  }

  it('gives print black text and Subheading spacing as separate classes', () => {
    renderEditor({ content: 'Body text.' })

    assert.ok(editorClasses().includes('print:text-black'))
    assert.ok(editorClasses().includes('[&_h2]:mb-2'))
  })

  it('shows a single newline from a plain-text document on its own line', () => {
    const content = 'First line\nSecond line'
    const { editor, onContentChange } = renderEditor({ content })

    assert.ok(editorClasses().includes('whitespace-pre-wrap'))
    assert.equal(editor().getMarkdown().trimEnd(), content)
    assert.equal(onContentChange.mock.callCount(), 0)
  })
})
